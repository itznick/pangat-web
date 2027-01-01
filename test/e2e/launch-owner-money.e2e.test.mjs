/**
 * Inventory and billing screens as the owner sees them, in a REAL browser against a RUNNING API with sign-up enabled, on a THROWAWAY database.
 *   UAT_WEB=http://127.0.0.1:5173 UAT_API=http://localhost:4000/api/v1 node --test test/e2e/launch-owner-money.e2e.test.mjs
 */
import { describe, it, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const slug = `money-${Math.random().toString(36).slice(2, 7)}`
const login = { email: `${slug}@example.com`, password: 'Str0ng-pass-1' }

let browser, me, oil, dish
const j = async (method, path, body) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(me ? { authorization: `Bearer ${me.accessToken}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const b = await r.json().catch(() => ({}))
  assert.ok(r.ok, `${method} ${path}: ${JSON.stringify(b)}`)
  return b.data
}
const ingredient = (name, unit, openingStock) => j('POST', '/inventory/ingredients', { restaurantId: me.outlets[0].id, name, unit, openingStock, minimumStock: 0, costPerUnit: 10 })

const DESKTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
/** Signed in as the owner; `routes` are answered by the test instead of the API */
const open = async (path, { size = DESKTOP, theme = 'light', routes = [] } = {}) => {
  const ctx = await browser.newContext(size)
  await ctx.addInitScript(([d, t]) => {
    localStorage.setItem('pangat_access_token', d.accessToken)
    localStorage.setItem('pangat_user', JSON.stringify(d.user))
    localStorage.setItem('pangat_org', JSON.stringify(d.organization))
    localStorage.setItem('pangat_outlets', JSON.stringify(d.outlets))
    localStorage.setItem('pangat_active_outlet_slug', d.outlets[0].slug)
    localStorage.setItem('pangat_theme', t)
  }, [me, theme])
  const p = await ctx.newPage()
  p.setDefaultTimeout(10_000)
  for (const [url, answer] of routes) await p.route(url, answer)
  await p.goto(WEB + path)
  return p
}
const fail = (status, message) => (r) => r.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ success: false, statusCode: status, message: [message] }) })
const subscription = (patch) => async (r) => {
  const res = await r.fetch()
  const body = await res.json()
  Object.assign(body.data.subscription, patch)
  await r.fulfill({ response: res, json: body })
}
const billing = async (patch) => {
  const p = await open('/admin/inventory', { routes: [['**/subscriptions/my-subscription', subscription(patch)]] })
  await p.getByRole('button', { name: /Manage/ }).click()
  await p.waitForURL(/\/admin\/subscription/)
  await p.getByText('Payment method').waitFor()
  return p
}
const row = (d, label) => d.getByText(label, { exact: true }).locator('xpath=..')
const adjust = (p, name) => p.getByRole('row', { name: new RegExp(name) }).getByRole('button', { name: /^Correct/ }).click()
const recipe = async (p) => {
  await p.getByRole('tab', { name: /Recipes/ }).click()
  await p.getByRole('row', { name: new RegExp(dish.name) }).getByRole('button', { name: /recipe/ }).click()
  return p.getByRole('dialog')
}
/** WCAG contrast of an element's text against what is really painted behind it */
const contrast = (loc) => loc.evaluate((el) => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const px = () => [...c.getImageData(0, 0, 1, 1).data]
  const chain = []
  for (let e = el; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor)
  c.fillStyle = '#fff'; c.fillRect(0, 0, 1, 1)
  for (const b of chain) { c.fillStyle = b; c.fillRect(0, 0, 1, 1) }
  const bg = px()
  c.fillStyle = getComputedStyle(el).color; c.fillRect(0, 0, 1, 1)
  const L = ([r, g, b]) => [r, g, b].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  const [a, b] = [L(bg), L(px())].sort((x, y) => y - x)
  return (a + 0.05) / (b + 0.05)
})

before(async () => {
  await j('POST', '/auth/onboard', { brandName: slug, ownerFullName: 'Mina Owner', mobileNumber: '9876500019', ...login, outletName: slug, branchArea: 'Pune', slug, upiVpa: 'money@upi', gstPercentage: 5, indoorTableCount: 2, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' })
  me = await j('POST', '/auth/login', login)
  dish = (await j('GET', `/menu/public/${slug}`)).items[0]
  browser = await chromium.launch()
})
afterEach(async () => { for (const c of browser.contexts()) await c.close() })
after(async () => { await browser?.close() })

describe('Inventory', () => {
  it('the first ingredient can be received straight after it was added', async () => {
    const p = await open('/admin/inventory')
    await p.getByRole('button', { name: 'Add ingredient' }).first().click()
    await p.getByLabel('Name', { exact: true }).fill('Desi Eggs')
    await p.getByLabel('Measured in').selectOption('PIECE')
    await p.getByRole('dialog').getByRole('button', { name: /^(Add|Create|Save)/ }).click()
    await p.getByRole('cell', { name: 'Desi Eggs', exact: true }).waitFor()
    oil = await ingredient('Mustard Oil', 'LITRE', 5)
    await p.getByRole('button', { name: 'Receive delivery' }).click()
    await p.getByRole('dialog').getByLabel(/^Amount/).fill('30')
    await p.getByRole('button', { name: 'Add to stock' }).click()
    await p.getByRole('cell', { name: '30 pieces', exact: true }).waitFor({ timeout: 5000 })
  })
  it('says it is loading, not that there is nothing', async () => {
    for (const size of [DESKTOP, PHONE]) {
      let release
      const held = new Promise((r) => { release = r })
      const p = await open('/admin/inventory', { size, routes: [['**/inventory/ingredients?*', async (r) => { await held; await r.continue() }]] })
      await p.getByRole('heading', { name: 'Stock', exact: true }).waitFor()
      await p.waitForTimeout(500)
      assert.equal(await p.getByText(/No ingredients found|Start with your five biggest costs/).filter({ visible: true }).count(), 0)
      release()
      await p.getByText('Mustard Oil').filter({ visible: true }).waitFor()
    }
  })
  it('a list that cannot be loaded says so, readably, in light and dark', async () => {
    for (const theme of ['light', 'dark']) {
      const p = await open('/admin/inventory', { theme, routes: [['**/inventory/ingredients?*', fail(400, 'Stock list broke')]] })
      const text = p.getByText('Stock list broke')
      await text.waitFor()
      assert.ok(await contrast(text) >= 4.5, `${theme} ${await contrast(text)}`)
      assert.ok(await contrast(p.getByRole('button', { name: 'Try again' })) >= 4.5, theme)
      assert.equal(await p.getByText(/No ingredients found|Start with your five biggest costs/).filter({ visible: true }).count(), 0)
    }
  })
  it('a ledger that cannot be loaded says so and can be tried again', async () => {
    const p = await open('/admin/inventory')
    await p.route('**/inventory/movements?*', fail(400, 'Ledger broke'))
    await p.getByRole('tab', { name: 'History' }).click()
    await p.getByRole('alert').getByText('Ledger broke').waitFor({ timeout: 5000 })
    assert.equal(await p.getByText(/No stock movements/).count(), 0)
    await p.unroute('**/inventory/movements?*')
    await p.getByRole('alert').getByRole('button', { name: 'Try again' }).click()
    await p.getByRole('listitem').filter({ hasText: 'Desi Eggs' }).first().waitFor()
  })
  it('an amount typed for one ingredient is not there for the next one', async () => {
    const p = await open('/admin/inventory')
    await adjust(p, 'Desi Eggs')
    await p.getByRole('dialog').getByRole('spinbutton').fill('12')
    await p.getByRole('dialog').getByRole('button', { name: 'Not now' }).click()
    await adjust(p, 'Mustard Oil')
    await p.getByRole('dialog').getByRole('heading', { name: /Mustard Oil/ }).waitFor()
    assert.equal(await p.getByRole('dialog').getByRole('spinbutton').inputValue(), '')
  })
  it('a new recipe starts in the unit of its ingredient, and saves', async () => {
    const p = await open('/admin/inventory')
    const d = await recipe(p)
    const unit = d.getByRole('combobox').nth(1)
    await unit.waitFor()
    assert.equal(await unit.inputValue(), 'PIECE')
    assert.equal(await d.getByRole('spinbutton').inputValue(), '1')
    await d.getByRole('button', { name: /Add another ingredient/ }).click()
    await d.getByRole('combobox').nth(2).selectOption(oil.id)
    assert.equal(await d.getByRole('combobox').nth(3).inputValue(), 'LITRE')
    await d.getByRole('spinbutton').nth(1).fill('0.05')
    await d.getByRole('button', { name: 'Save recipe' }).click()
    await p.getByText('Recipe on').first().waitFor({ timeout: 5000 })
  })
  it('a recipe that cannot be loaded is not offered as a new one', async () => {
    const p = await open('/admin/inventory')
    await p.getByRole('tab', { name: /Recipes/ }).click()
    await p.route('**/inventory/recipes/**', fail(400, 'Recipe broke'))
    const d = await recipe(p)
    await d.getByRole('alert').getByText('Recipe broke').waitFor({ timeout: 5000 })
    assert.equal(await d.getByRole('button', { name: /^Save/ }).count(), 0)
    await p.unroute('**/inventory/recipes/**')
    await d.getByRole('button', { name: 'Try again' }).click()
    await d.getByRole('button', { name: 'Remove this recipe' }).waitFor() // the saved recipe is there again, not an empty new one
  })
  it('what is typed in a recipe survives a dish selling out elsewhere', async () => {
    const p = await open('/admin/inventory')
    await p.waitForLoadState('networkidle')
    const d = await recipe(p)
    await d.getByRole('spinbutton').first().fill('7')
    // someone else marks another dish sold out: every open screen hears it
    const other = (await j('GET', `/menu/public/${slug}`)).items.find((i) => i.id !== dish.id)
    await j('PATCH', `/menu/items/${other.id}/availability`, { isAvailable: false })
    await p.waitForTimeout(1500)
    assert.equal(await d.getByRole('spinbutton').first().inputValue(), '7')
  })
})

describe('Plan and billing', () => {
  const periodEnd = new Date(Date.now() + 9 * 864e5).toISOString()
  it('says auto-pay is on when it is, and offers to set it up only when it is not', async () => {
    const on = await billing({ status: 'ACTIVE', razorpaySubscriptionId: 'sub_x', currentPeriodEnd: periodEnd })
    assert.match(await row(on, 'Payment method').innerText(), /Auto-pay/i)
    assert.equal(await on.getByText('Not set up').count(), 0)
    assert.equal(await on.getByRole('button', { name: 'Set up' }).count(), 0)
    const off = await billing({ status: 'ACTIVE', razorpaySubscriptionId: null, currentPeriodEnd: periodEnd })
    await off.getByRole('button', { name: 'Set up' }).waitFor()
  })
  it('announces no payment for a plan that has ended', async () => {
    for (const status of ['CANCELLED', 'EXPIRED']) {
      const d = await billing({ status, currentPeriodEnd: new Date(Date.now() - 864e5).toISOString() })
      assert.equal(await d.getByText('Next payment').count(), 0, status)
      assert.equal(await d.getByText('Renews on').count(), 0, status)
      await d.getByText('Ended on').waitFor()
    }
  })
  it('with renewal turned off, promises no payment from the menu or on the page', async () => {
    const patch = { status: 'ACTIVE', razorpaySubscriptionId: 'sub_x', cancelAtPeriodEnd: true, currentPeriodEnd: periodEnd }
    const d = await billing(patch)
    assert.equal(await d.getByText('Next payment').count(), 0)
    await d.getByText('Access until').waitFor()
    const p = await open('/admin/subscription', { routes: [['**/subscriptions/my-subscription', subscription(patch)]] })
    await p.getByText('Renewal is off', { exact: true }).waitFor()
    assert.equal(await p.getByText('Renews on').count(), 0)
  })
  it('does not tell a new restaurant on the free trial that its plan is gone', async () => {
    const p = await open('/admin/subscription?tab=plans')
    await p.getByText(/Prices exclude/).waitFor()
    assert.equal(await p.getByText(/no longer offer/).count(), 0)
  })
  it('a feature that is not in the plan is explained readably and fits a phone', async () => {
    for (const theme of ['light', 'dark']) {
      const p = await open('/admin/inventory', { size: PHONE, theme, routes: [['**/inventory/ingredients?*', fail(402, 'Inventory is not in your plan.')]] })
      for (const t of ['This is not in your plan', 'Inventory is not in your plan.', 'See plans']) {
        const el = p.getByRole('alert').filter({ hasText: 'This is not in your plan' }).getByText(t, { exact: true })
        await el.waitFor()
        assert.ok(await contrast(el) >= 4.5, `${theme} "${t}" ${await contrast(el)}`)
      }
      const box = await p.getByRole('alert').filter({ hasText: 'This is not in your plan' }).boundingBox()
      assert.ok(box.x >= 12 && box.x + box.width <= 378, 'does not touch the edges')
      const button = p.getByRole('button', { name: 'See plans' })
      assert.notEqual(await button.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)', 'looks like a button')
    }
  })
})

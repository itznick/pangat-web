/**
 * Guest ordering in a REAL browser against a RUNNING API with sign-up enabled, on a THROWAWAY database.
 *   UAT_WEB=http://127.0.0.1:5173 UAT_API=http://localhost:4000/api/v1 node --test test/e2e/launch-guest.e2e.test.mjs
 */
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { tableLinks } from './support/table-links.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const run = Math.random().toString(36).slice(2, 7)
const A = `guest-a-${run}`, B = `guest-b-${run}`
const LONG = `Supercalifragilistic${'dosachutney'.repeat(4)}`

let browser, owner, first, qrA, qrB
const j = async (method, path, { token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const b = await r.json().catch(() => ({}))
  return { status: r.status, data: b.data, message: b.message }
}
const must = (r, status) => { assert.equal(r.status, status, JSON.stringify(r)); return r.data }
const signUp = async (slug, n) => {
  const login = { email: `${slug}@example.com`, password: 'Str0ng-pass-1' }
  must(await j('POST', '/auth/onboard', { body: { brandName: slug, ownerFullName: 'Gita Owner', mobileNumber: `987650001${n}`, ...login, outletName: slug, branchArea: 'Pune', slug, upiVpa: `guest${n}${run}@upi`, gstPercentage: 5, indoorTableCount: 4, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' } }), 201)
  return must(await j('POST', '/auth/login', { body: login }), 200)
}
const staff = (method, path, body) => j(method, path, { token: owner.accessToken, body })
const ordersCount = async () => (await staff('GET', `/orders?restaurantSlug=${A}&limit=100`)).data.length
const setPrice = async (price) => must(await staff('PATCH', `/menu/items/${first.id}/price`, { price }), 200)

const phone = (opts = {}) => browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, colorScheme: 'light', ...opts })
const open = async (ctx, path) => { const p = await ctx.newPage(); await p.goto(WEB + path, { waitUntil: 'networkidle' }); return p }
const pill = (p) => p.getByRole('button', { name: /^Review order/ })
const addFirst = (p) => p.getByRole('button', { name: `Add ${first.name} to order` }).click()
/** The button of the open checkout sheet that places the order, whatever the payment method calls it */
const place = (p) => p.locator('[role=dialog]:not([inert]) button', { hasText: '₹' }).last()

before(async () => {
  owner = await signUp(A, 1)
  const ownerB = await signUp(B, 2)
  qrA = await tableLinks(API, A, owner.accessToken)
  qrB = await tableLinks(API, B, ownerB.accessToken)
  must(await staff('POST', `/restaurants/${owner.outlets[0].id}/upi/confirm`, { vpa: `guest1${run}@upi` }), 201)
  must(await staff('PATCH', `/restaurants/${A}/settings`, { serviceChargePercentage: 10 }), 200)
  const menu = must(await j('GET', `/menu/public/${A}`), 200)
  first = menu.items.find((i) => i.modifiers.length === 0)
  must(await staff('POST', '/menu/items', { name: LONG, price: 99, categoryId: menu.categories[0].id, isVeg: true, restaurantSlug: A }), 201)
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

describe('Guest ordering', () => {
  it('a very long dish name neither widens the page nor hides the cart button, which is readable in light mode', async () => {
    const ctx = await phone(), p = await open(ctx, qrA.path('T01'))
    await addFirst(p)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320)
    const box = await pill(p).boundingBox()
    assert.ok(box.y + box.height <= 568 && box.x + box.width <= 320, JSON.stringify(box))
    assert.equal(await pill(p).getByText('Tap to check your order').evaluate((e) => getComputedStyle(e).color), 'rgb(255, 255, 255)')
    await ctx.close()
  })

  it('an order whose answer was lost, then a reload and a second try, is one order', async () => {
    const ctx = await phone(), p = await open(ctx, qrA.path('T01'))
    await addFirst(p)
    const start = await ordersCount()
    // the server gets the order; the phone never hears back
    await ctx.route(/\/api\/v1\/orders$/, async (r) => { await r.fetch(); await r.abort() }, { times: 1 })
    await pill(p).click()
    await place(p).click()
    await p.getByRole('alert').first().waitFor()
    assert.equal(await ordersCount(), start + 1)
    await p.reload({ waitUntil: 'networkidle' })
    await pill(p).click()
    await place(p).click()
    await p.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), start + 1)
    await ctx.close()
  })

  it('a price that went up is shown before it is charged', async () => {
    const ctx = await phone(), p = await open(ctx, qrA.path('T02'))
    await addFirst(p)
    await pill(p).click()
    const start = await ordersCount()
    await setPrice(Number(first.price) + 100)
    try {
      await place(p).click()
      await p.getByText(/Prices have changed/).waitFor()
      assert.equal(await ordersCount(), start)
      const total = ((Number(first.price) + 100) * 1.05).toFixed(2)
      await p.locator('[role=dialog]:not([inert]) button', { hasText: total }).click()
      await p.waitForURL(/\/order\//)
      assert.equal(await ordersCount(), start + 1)
    } finally { await setPrice(Number(first.price)) }
    await ctx.close()
  })

  it('each restaurant keeps its own cart, and an order in one tab empties the same cart in the other', async () => {
    const ctx = await phone(), one = await open(ctx, qrA.path('T03'))
    await addFirst(one)
    const other = await open(ctx, qrB.path('T01'))
    assert.equal(await pill(other).count(), 0)
    const two = await open(ctx, qrA.path('T03'))
    assert.equal(await pill(two).count(), 1)
    await pill(one).click()
    await place(one).click()
    await one.waitForURL(/\/order\//)
    await pill(two).waitFor({ state: 'detached' })
    await ctx.close()
  })

  it('the UPI sheet takes the focus, and a paid bill offers no service charge', async () => {
    const ctx = await phone(), p = await open(ctx, qrA.path('T04'))
    await addFirst(p)
    await pill(p).click()
    await place(p).click()
    await p.waitForURL(/\/order\//)
    const id = p.url().match(/order\/([^?]+)/)[1]
    await p.getByRole('button', { name: /Show UPI QR/ }).click()
    await p.waitForFunction(() => Boolean(document.activeElement?.closest('[role=dialog]')))
    assert.equal(await p.getByRole('button', { name: 'Close', exact: true }).evaluate((e) => e.offsetWidth), 44)
    await p.keyboard.press('Escape')
    const add = p.getByRole('button', { name: 'Add', exact: true })
    await add.waitFor()
    must(await staff('PATCH', `/orders/${id}/mark-paid`), 200)
    await add.waitFor({ state: 'detached' })
    await ctx.close()
  })

  it('the Back button closes the checkout and stays on the menu; after ordering, one Back returns to the menu', async () => {
    const ctx = await phone(), p = await ctx.newPage()
    const menu = WEB + qrA.path('T02'), sheet = p.locator('[role=dialog]:not([inert])')
    await p.goto(`${WEB}/terms`)
    await p.goto(menu, { waitUntil: 'networkidle' })
    await addFirst(p)
    await pill(p).click()
    await sheet.waitFor()
    await p.goBack()
    await sheet.waitFor({ state: 'detached', timeout: 5000 })
    assert.equal(p.url(), menu)
    await pill(p).waitFor() // the cart is still there

    // closed another way: nothing is left behind, so Back leaves the menu at the first press
    await pill(p).click()
    await sheet.waitFor()
    await p.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await p.waitForFunction(() => !history.state?.sheet)
    await p.goBack()
    await p.waitForURL(/\/terms$/)

    await p.goForward({ waitUntil: 'networkidle' })
    await pill(p).click()
    await place(p).click()
    await p.waitForURL(/\/order\//)
    await p.goBack()
    await p.waitForURL(menu)
    await p.getByRole('button', { name: `Add ${first.name} to order` }).waitFor()
    assert.equal(await sheet.count(), 0)
    await ctx.close()
  })

  it('a menu link without a table opens the menu', async () => {
    const ctx = await phone(), p = await open(ctx, `/r/${A}`)
    await p.getByRole('button', { name: `Add ${first.name} to order` }).waitFor()
    await ctx.close()
  })
})

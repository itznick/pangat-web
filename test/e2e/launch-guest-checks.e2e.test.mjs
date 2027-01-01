/**
 * A guest confirms who they are after "Place order", and cannot order for another table by editing the link. REAL browser, RUNNING API on a
 * THROWAWAY database, and the API repo's pretend mailbox (node test/support/order-codes.mjs 4188), which the codes really travel through.
 *   UAT_WEB=http://127.0.0.1:5173 UAT_API=http://localhost:4000/api/v1 UAT_CODES=http://127.0.0.1:4188 node --test test/e2e/launch-guest-checks.e2e.test.mjs
 */
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { tableLinks } from './support/table-links.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const CODES = process.env.UAT_CODES || 'http://127.0.0.1:4188'
const SHOTS = process.env.SHOTS
const run = Math.random().toString(36).slice(2, 7)
const A = `checks-${run}`
let browser, owner, first, qr, n = 0

const j = async (method, path, { token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const b = await r.json().catch(() => ({}))
  return { status: r.status, data: b.data, message: b.message }
}
const must = (r, status) => { assert.equal(r.status, status, JSON.stringify(r)); return r.data }
const orders = async () => must(await j('GET', `/orders?restaurantSlug=${A}&limit=100`, { token: owner.accessToken }), 200)
const until = async (fn, ms = 45_000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) { const v = await fn(); if (v) return v } return null }
const mode = async () => (await j('GET', `/menu/public/${A}`)).data.restaurant.guestChecks.verify
const codeFor = async (email) => { const c = await until(async () => { const r = await fetch(`${CODES}/code?to=${encodeURIComponent(email)}`); return r.ok ? r.text() : null }, 10_000); assert.ok(c, `no code for ${email}`); return c }
const newGuest = () => ({ phone: `98${String(10_000_000 + ++n)}`, email: `g-${run}-${n}@example.com` })

const phone = (opts = {}) => browser.newContext({ viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true, colorScheme: 'light', ...opts })
const open = async (ctx, path) => { const p = await ctx.newPage(); p.problems = []; p.on('pageerror', (e) => p.problems.push(e.message)); await p.goto(WEB + path, { waitUntil: 'networkidle' }); return p }
const sheet = (p) => p.locator('[role=dialog]:not([inert])')
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/checks-${name}.png` }) } }
async function toCheckout(p) {
  await p.getByRole('button', { name: `Add ${first.name} to order` }).click()
  await p.getByRole('button', { name: /^Review order/ }).click()
  await sheet(p).waitFor()
}
const place = (p) => sheet(p).locator('button', { hasText: '₹' }).last().click()
async function fillDetails(p, g) {
  await sheet(p).getByText('One quick check').waitFor() // typing starts once the sheet is really open
  await p.getByLabel('Mobile number').fill(g.phone)
  await p.getByLabel('Email', { exact: true }).fill(g.email)
  const tick = sheet(p).getByRole('checkbox')
  if (await tick.count()) await tick.check()
  await p.getByRole('button', { name: 'Email me the code' }).click()
}

before(async () => {
  const login = { email: `${A}@example.com`, password: 'Str0ng-pass-1' }
  must(await j('POST', '/auth/onboard', { body: { brandName: 'Checks Cafe', ownerFullName: 'Gita Owner', mobileNumber: '9876500019', ...login, outletName: 'Checks Cafe', branchArea: 'Pune', slug: A, upiVpa: `ck${run}@upi`, gstPercentage: 5, indoorTableCount: 4, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' } }), 201)
  owner = must(await j('POST', '/auth/login', { body: login }), 200)
  qr = await tableLinks(API, A, owner.accessToken)
  first = must(await j('GET', `/menu/public/${A}`), 200).items.find((i) => i.modifiers.length === 0)
  assert.ok((await fetch(`${CODES}/on`, { method: 'POST' })).ok, 'start the pretend mailbox of the API repo first (test/support/order-codes.mjs)')
  assert.ok(await until(async () => (await mode()) === 'EMAIL'), 'the API did not switch order codes on')
  browser = await chromium.launch()
})
after(async () => {
  await fetch(`${CODES}/off`, { method: 'POST' })
  await until(async () => (await mode()) === null) // the suites after this one order without codes
  await browser?.close()
})

describe('who is ordering', () => {
  it('after "Place order" the guest gives number and email, types the code, and only then the kitchen gets the order', async () => {
    const ctx = await phone(), p = await open(ctx, qr.path('T01')), g = newGuest(), start = (await orders()).length
    await toCheckout(p)
    assert.equal(await sheet(p).getByLabel(/Mobile Number/).count(), 0, 'the number is asked once, after ordering')
    await place(p)
    await sheet(p).getByText('One quick check').waitFor()
    await shot(p, 'details')
    // nothing filled in: say what is missing, send nothing
    await p.getByRole('button', { name: 'Email me the code' }).click()
    await p.getByText('Enter your 10-digit mobile number.').waitFor(); await p.getByText(/Please tick to continue/).waitFor()
    await shot(p, 'details-missing')
    await fillDetails(p, g)
    await p.getByText('Enter the code', { exact: true }).waitFor()
    assert.equal((await orders()).length, start, 'no order yet')
    const code = await codeFor(g.email)
    await p.locator('#vg-code').fill(code === '111111' ? '222222' : '111111')
    await p.getByRole('alert').getByText(/not right/).waitFor()
    await shot(p, 'code-wrong')
    await p.locator('#vg-code').fill(code)
    await p.waitForURL(/\/order\//)
    const list = await orders(); assert.equal(list.length, start + 1)
    const o = list.find((x) => x.customerEmail === g.email)
    assert.equal(o.customerPhone, g.phone); assert.equal(o.tableNumber, 'T01'); assert.equal(o.contactChannel, 'EMAIL')
    await p.getByRole('button', { name: /Add more food/ }).waitFor()
    assert.ok(!(await p.content()).includes(g.email), 'the tracking page does not show the address')

    // "Add more items" goes back to a menu that can order for the table, and the second round needs no code
    await p.getByRole('button', { name: /Add more food/ }).click()
    await p.waitForURL(/\/t\/T01\?k=/)
    await toCheckout(p)
    await sheet(p).getByText(`••••••${g.phone.slice(-4)}`).waitFor()
    await sheet(p).getByText(/Ordering as/).scrollIntoViewIfNeeded(); await shot(p, 'second-round')
    await place(p)
    await p.waitForURL(/\/order\//)
    assert.equal((await orders()).length, start + 2)
    assert.deepEqual(p.problems, []); await ctx.close()
  })

  it('a phone that reloads the page while the guest reads the email comes back to the code', async () => {
    const ctx = await phone(), p = await open(ctx, qr.path('T02')), g = newGuest()
    await toCheckout(p); await place(p); await fillDetails(p, g)
    await sheet(p).locator('#vg-code').waitFor()
    await p.reload({ waitUntil: 'networkidle' })
    await p.getByRole('button', { name: /^Review order/ }).click(); await place(p)
    await p.locator('#vg-code').fill(await codeFor(g.email))
    await p.waitForURL(/\/order\//); await ctx.close()
  })

  it('Back returns to the checkout with the cart intact, and nothing was ordered', async () => {
    const ctx = await phone(), p = await open(ctx, qr.path('T02')), start = (await orders()).length
    await toCheckout(p); await place(p)
    await sheet(p).getByText('One quick check').waitFor()
    await p.goBack()
    await sheet(p).getByRole('heading', { name: 'Your order', exact: true }).waitFor()
    assert.match(p.url(), /\/t\/T02\?k=/); assert.equal((await orders()).length, start); await ctx.close()
  })

  it('a signed-in owner trying their own QR code is asked like any guest', async () => {
    const ctx = await phone(); await ctx.addInitScript((t) => localStorage.setItem('pangat_access_token', t), owner.accessToken)
    const p = await open(ctx, qr.path('T02')); await toCheckout(p); await place(p)
    await sheet(p).getByText('One quick check').waitFor(); await ctx.close()
  })

  it('fits the smallest phone and a wide screen, light and dark', async () => {
    for (const [name, o] of [['320', { viewport: { width: 320, height: 568 } }], ['dark', { colorScheme: 'dark' }], ['desktop', { viewport: { width: 1280, height: 800 }, isMobile: false }]]) {
      const ctx = await phone(o), p = await open(ctx, qr.path('T03')); await toCheckout(p); await place(p)
      const b = p.getByRole('button', { name: 'Email me the code' }); await b.waitFor(); await shot(p, `details-${name}`)
      const box = await b.boundingBox(), v = p.viewportSize()
      assert.ok(box.y + box.height <= v.height && box.x >= 0 && box.x + box.width <= v.width, `${name} ${JSON.stringify(box)}`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name); await ctx.close()
    }
  })
})

describe('editing the link', () => {
  it('table 1 changed to table 2 cannot order at all: the menu can be read, nothing can be added, no silent switch to takeaway', async () => {
    const key = qr.key('T01'), start = (await orders()).length
    for (const [name, path, says] of [['other-table', `/r/${A}/t/T02?k=${key}`, /can’t order for table T02/], ['no-key', `/r/${A}/t/T02`, /can’t order for table T02/], ['made-up', `/r/${A}/t/T02?k=xxxx`, /can’t order for table T02/], ['no-such', `/r/${A}/t/T77?k=${key}`, /don’t have a table “T77”/]]) {
      const ctx = await phone(), p = await open(ctx, path)
      await p.getByText(says).waitFor(); await p.getByText(first.name, { exact: true }).first().waitFor(); await shot(p, `link-${name}`)
      assert.equal(await p.getByRole('button', { name: /^Add .* to order/ }).count(), 0, `${name}: nothing can be added`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
      assert.deepEqual(p.problems, []); await ctx.close()
    }
    assert.equal((await orders()).length, start)
  })

  it('a cart filled at table 1 cannot be sent after the link is changed, and works again on the right link', async () => {
    const ctx = await phone(), p = await open(ctx, qr.path('T01'))
    await p.getByRole('button', { name: `Add ${first.name} to order` }).click()
    await p.getByRole('button', { name: /^Review order/ }).waitFor()
    await p.goto(`${WEB}/r/${A}/t/T02?k=${qr.key('T01')}`, { waitUntil: 'networkidle' })
    await p.getByText(/can’t order for table T02/).waitFor()
    assert.equal(await p.getByRole('button', { name: /^Review order/ }).count(), 0, 'no way to the checkout'); await shot(p, 'link-with-cart')
    await p.goto(WEB + qr.path('T01'), { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: /^Review order/ }).waitFor(); await ctx.close()
  })

  it('a card replaced while the guest is at the checkout: the order is refused and does not turn into a takeaway', async () => {
    const ctx = await phone(), p = await open(ctx, qr.path('T03')), start = (await orders()).length
    await toCheckout(p)
    const t = must(await j('GET', `/tables?restaurantSlug=${A}`, { token: owner.accessToken }), 200).find((x) => x.tableNumber === 'T03')
    must(await j('POST', `/tables/${t.id}/new-qr`, { token: owner.accessToken }), 201)
    await place(p)
    const send = sheet(p).getByRole('button', { name: /Scan your table’s QR code to order/ }); await send.waitFor(); assert.ok(await send.isDisabled())
    await sheet(p).getByText(/scan the QR code on your table again/i).first().waitFor(); await shot(p, 'replaced-at-checkout')
    assert.equal(await sheet(p).getByRole('button', { name: 'Takeaway' }).count(), 0)
    assert.equal(await sheet(p).getByLabel(/Pickup Customer Name/).count(), 0)
    assert.equal((await orders()).length, start); await ctx.close()
  })

  it('the restaurant’s own takeaway link still takes takeaway orders, and points table guests to their QR code', async () => {
    const ctx = await phone(), p = await open(ctx, `/r/${A}`); await toCheckout(p)
    assert.ok(await sheet(p).getByRole('button', { name: 'Takeaway' }).isVisible())
    assert.equal(await sheet(p).getByRole('button', { name: 'Dine-in' }).count(), 0)
    assert.equal(await sheet(p).getByLabel(/Table Number/).count(), 0, 'no table can be typed in')
    await sheet(p).getByText(/Scan the QR code on your table/).waitFor(); await ctx.close()
  })

  it('an outlet that only serves tables says to scan instead of offering a form that cannot work', async () => {
    const ops = must(await j('GET', `/restaurants/${A}`, { token: owner.accessToken }), 200).operations ?? {}
    const save = (orderTypes) => j('PATCH', `/restaurants/${A}/settings`, { token: owner.accessToken, body: { operations: { ...ops, orderTypes } } })
    must(await save({ dineIn: true, takeaway: false, delivery: false }), 200)
    try {
      const ctx = await phone(), p = await open(ctx, `/r/${A}`); await toCheckout(p)
      assert.ok(await sheet(p).getByRole('button', { name: /Scan your table’s QR code to order/ }).isDisabled()); await shot(p, 'dine-in-only'); await ctx.close()
    } finally { must(await save({ dineIn: true, takeaway: true, delivery: false }), 200) }
  })

  it('another order’s number in the tracking link shows nothing', async () => {
    const list = await orders(); const [x, y] = list
    const token = 'f'.repeat(48); const ctx = await phone(), p = await open(ctx, `/r/${A}/order/${x.id}?token=${token}`)
    assert.ok(!(await p.locator('body').textContent()).includes(y.items[0].name)); await shot(p, 'tracking-tampered'); await ctx.close()
  })
})

describe('the owner', () => {
  const asOwner = async (path, o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', ...o })
    await ctx.addInitScript((d) => { for (const [k, v] of Object.entries({ pangat_access_token: d.accessToken, pangat_user: JSON.stringify(d.user), pangat_org: JSON.stringify(d.organization), pangat_outlets: JSON.stringify(d.outlets), pangat_active_outlet_slug: d.outlets[0].slug })) localStorage.setItem(k, v) }, owner)
    return open(ctx, path)
  }
  it('sees who ordered on the order', async () => {
    const o = (await orders()).find((x) => x.customerEmail)
    const p = await asOwner('/admin/orders')
    await p.getByRole('textbox', { name: 'Search orders' }).fill(o.customerEmail)
    await p.locator('button:visible', { hasText: 'Bill' }).first().click()
    const who = p.getByRole('region', { name: 'Who ordered' }); await who.waitFor()
    assert.match(await who.textContent(), new RegExp(`${o.customerPhone}.*${o.customerEmail.replace(/\./g, '\\.')}.*Email confirmed`)); await shot(p, 'owner-who'); await p.context().close()
  })
  it('a new code for one table: the old card stops, the new card works', async () => {
    const old = qr.path('T04'); const p = await asOwner('/admin/tables'); p.on('dialog', (d) => d.accept())
    await shot(p, 'owner-tables')
    await p.getByRole('button', { name: /^T04/ }).click()
    await p.getByRole('button', { name: /Make a new code/ }).click()
    await p.getByRole('dialog', { name: 'Table QR cards' }).waitFor(); await shot(p, 'owner-new-card'); await p.context().close()
    const fresh = (await tableLinks(API, A, owner.accessToken)).path('T04'); assert.notEqual(fresh, old)
    const ctx = await phone(); let g = await open(ctx, old); await g.getByText(/can’t order for table T04/).waitFor()
    g = await open(ctx, fresh); assert.equal(await g.getByText(/can’t order/).count(), 0); await ctx.close()
  })
})

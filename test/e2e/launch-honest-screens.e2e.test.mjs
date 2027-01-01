/**
 * A screen never says one thing while another is true: "you have none" when a list could not be loaded, "Live" beside a switch that is
 * off, "paused" before it is saved. REAL browser, RUNNING API on a THROWAWAY database.
 *   UAT_WEB=http://127.0.0.1:5173 node --test test/e2e/launch-honest-screens.e2e.test.mjs
 */
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { tableLinks } from './support/table-links.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const SHOTS = process.env.SHOTS
const run = Math.random().toString(36).slice(2, 7)
const SLUG = `honest-${run}`
let browser, owner, qr, item

const j = async (method, path, { token, body, key } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { 'x-idempotency-key': key } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const b = await r.json().catch(() => ({}))
  return { status: r.status, data: b.data, message: b.message }
}
const must = (r, status) => { assert.equal(r.status, status, JSON.stringify(r)); return r.data }
/** A page as the owner; `broken` lists the API paths that fail, as they would on a bad connection. */
async function open(path, { broken = [], signedIn = true, ...o } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', ...o })
  if (signedIn) await ctx.addInitScript((d) => { for (const [k, v] of Object.entries({ pangat_access_token: d.accessToken, pangat_user: JSON.stringify(d.user), pangat_org: JSON.stringify(d.organization), pangat_outlets: JSON.stringify(d.outlets), pangat_active_outlet_slug: d.outlets[0].slug })) localStorage.setItem(k, v) }, owner)
  const p = await ctx.newPage()
  p.broken = new Set(broken)
  await p.route('**/api/v1/**', (r) => ([...p.broken].some((b) => new URL(r.request().url()).pathname.includes(b)) ? r.abort() : r.continue()))
  await p.goto(WEB + path); await p.waitForTimeout(1500)
  return p
}
const shot = (p, name) => (SHOTS ? p.screenshot({ path: `${SHOTS}/honest-${name}.png` }) : null)
const seen = (p, text) => p.getByText(text).locator('visible=true').first()
const gone = async (p, text) => assert.equal(await p.getByText(text).locator('visible=true').count(), 0, `"${text}" must not be shown`)

before(async () => {
  const login = { email: `${SLUG}@example.com`, password: 'Str0ng-pass-1' }
  must(await j('POST', '/auth/onboard', { body: { brandName: 'Honest Cafe', ownerFullName: 'Hari Owner', mobileNumber: '9876500021', ...login, outletName: 'Honest Cafe', branchArea: 'Pune', slug: SLUG, upiVpa: `hn${run}@upi`, gstPercentage: 5, indoorTableCount: 3, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' } }), 201)
  owner = must(await j('POST', '/auth/login', { body: login }), 200)
  qr = await tableLinks(API, SLUG, owner.accessToken)
  item = must(await j('GET', `/menu/public/${SLUG}`), 200).items[0]
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

describe('a list that could not be loaded is never "you have none"', () => {
  it('kitchen: not "Nothing here right now" until the orders have been read, then it recovers by itself', async () => {
    const p = await open(`/kds/${SLUG}`, { broken: ['/orders'] })
    await seen(p, 'Orders could not be loaded. Trying again…').waitFor(); await shot(p, 'kitchen')
    await gone(p, 'Nothing here right now'); await gone(p, /^0$/)
    p.broken.clear(); await p.evaluate(() => window.dispatchEvent(new Event('online')))
    await seen(p, 'Nothing here right now').waitFor(); await p.context().close()
  })
  it('tables and dashboard: not "add your first table"', async () => {
    const p = await open('/admin/tables', { broken: ['/tables'] })
    await seen(p, 'Your tables could not be loaded').waitFor(); await shot(p, 'tables'); await gone(p, /No tables (configured|yet)/); await gone(p, 'Add your first table'); await p.context().close()
    const d = await open('/admin/dashboard', { broken: ['/tables'] })
    await seen(d, /Your tables could not be loaded/).waitFor(); await gone(d, /No tables (configured|yet)/); await d.context().close()
  })
  it('menu: says it failed; a search without a match says that', async () => {
    const p = await open('/admin/menu', { broken: ['/menu/'] })
    await seen(p, 'Your menu could not be loaded').waitFor(); await shot(p, 'menu'); await p.context().close()
    const q = await open('/admin/menu'); await q.getByPlaceholder(/Search/i).last().fill('zzzz'); await seen(q, 'No dish matches your search or category.').waitFor(); await q.context().close()
  })
  it('notifications: not "all caught up"', async () => {
    const p = await open('/admin/dashboard', { broken: ['inbox', 'feedback'] })
    await p.getByRole('button', { name: /^Notices/ }).click()
    await seen(p, 'Notices could not be loaded').waitFor(); await shot(p, 'notifications'); await gone(p, /all caught up/); await p.context().close()
  })
})

describe('words agree with the switch beside them', () => {
  it('menu on a phone: a sold-out dish is not called live', async () => {
    const p = await open('/admin/menu', { viewport: { width: 375, height: 800 } })
    const sw = p.getByRole('switch', { name: new RegExp(`^${item.name}:`) }).locator('visible=true').first(), word = sw.locator('xpath=..').first()
    assert.match(await word.textContent(), /On the menu/); await sw.click(); await p.waitForTimeout(600)
    assert.match(await word.textContent(), /Sold out/); assert.equal(await sw.getAttribute('aria-checked'), 'false'); await shot(p, 'menu-switch')
    await sw.click(); await p.waitForTimeout(600); await p.context().close()
  })
  it('settings: pausing says "when you save" until it is saved', async () => {
    const p = await open('/admin/settings'); await p.getByRole('tab', { name: /Ordering and hours/ }).click()
    await p.getByRole('switch', { name: /Taking orders/ }).click()
    await seen(p, 'Ordering pauses when you save').waitFor(); await gone(p, 'Ordering is paused'); await shot(p, 'pause')
    assert.notEqual(must(await j('GET', `/menu/public/${SLUG}`), 200).restaurant.operations?.acceptingOrders, false)
    await p.context().close()
  })
})

describe('a cancelled order', () => {
  it('is not to be shown at the counter and has no progress', async () => {
    const o = must(await j('POST', '/orders', { key: `honest-${run}`, body: { restaurantSlug: SLUG, orderType: 'DINE_IN', tableNumber: 'T01', tableKey: qr.key('T01'), paymentMethod: 'PAY_AT_COUNTER', items: [{ menuItemId: item.id, quantity: 1 }] } }), 201)
    const c = await j('POST', `/orders/${o.id}/cancel`, { token: owner.accessToken, body: { reason: 'Guest changed their mind' } }); assert.ok(c.status < 300, JSON.stringify(c))
    const p = await open(`/r/${SLUG}/order/${o.id}?token=${o.trackingToken}`, { signedIn: false, viewport: { width: 375, height: 700 } })
    await seen(p, 'This order will not be prepared').waitFor(); await shot(p, 'cancelled'); assert.equal(await p.getByRole('region', { name: 'Order progress' }).count(), 0); await gone(p, /Show this/); await p.context().close()
  })
})

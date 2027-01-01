/**
 * Geofenced ordering in a REAL browser (simulated GPS) against a RUNNING API with sign-up enabled, on a THROWAWAY database.
 *   UAT_WEB=http://127.0.0.1:5173 UAT_API=http://localhost:4000/api/v1 [SHOTS=dir] node --test test/e2e/geofence.e2e.test.mjs
 */
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { tableLinks } from './support/table-links.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const SHOTS = process.env.SHOTS
const run = Math.random().toString(36).slice(2, 7)
const SLUG = `geo-${run}`
const OWNER = { email: `geo-${run}@example.com`, password: 'Str0ng-pass-1' }
const CAFE = { latitude: 18.536208, longitude: 73.893974 }
const HOME = { latitude: 18.5679, longitude: 73.9143, accuracy: 15 }
const PHONE = { width: 375, height: 740 }

let qr
let browser; let owner
const j = async (method, path, { token, body, key } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { 'x-idempotency-key': key } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const b = await r.json().catch(() => ({}))
  return { status: r.status, data: b.data, code: b.code, message: b.message }
}
const setFence = (geofence) => j('PATCH', `/restaurants/${SLUG}/settings`, { token: owner.accessToken, body: { operations: { geofence } } })
const ordersCount = async () => (await j('GET', `/orders?restaurantSlug=${SLUG}&limit=100`, { token: owner.accessToken })).data.length

async function open(path, { viewport = PHONE, at, allow = true, signedIn = false, theme = 'dark' } = {}) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 1100, geolocation: at, permissions: allow && at ? ['geolocation'] : [] })
  const page = await ctx.newPage()
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  await page.addInitScript(([d, theme]) => {
    localStorage.setItem('pangat_theme', theme)
    if (!d) return
    localStorage.setItem('pangat_access_token', d.accessToken); localStorage.setItem('pangat_user', JSON.stringify(d.user))
    localStorage.setItem('pangat_org', JSON.stringify(d.organization)); localStorage.setItem('pangat_outlets', JSON.stringify(d.outlets))
    localStorage.setItem('pangat_active_outlet_slug', d.outlets[0].slug)
  }, [signedIn ? owner : null, theme])
  await page.goto(WEB + path, { waitUntil: 'networkidle' })
  return page
}
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Put the first plain dish in the cart and open checkout at table T01 */
async function toCheckout(page) {
  const add = page.getByRole('button', { name: /^add\b/i }).first()
  await add.click()
  const confirm = page.getByRole('button', { name: /add to (cart|order)|add item/i })
  if (await confirm.isVisible().catch(() => false)) await confirm.click()
  await page.getByRole('button', { name: /view order|view cart|checkout/i }).first().click()
  await page.getByRole('dialog').filter({ hasText: /GST \(/ }).waitFor()
  await page.getByRole('radio', { name: /Pay at Counter/ }).click()
}
const place = (page) => page.getByRole('button', { name: /Place order/ }).click()

before(async () => {
  const on = await j('POST', '/auth/onboard', { body: { brandName: `Geo ${run}`, ownerFullName: 'Gita Owner', mobileNumber: '9876500002', ...OWNER, outletName: 'Geo Cafe', branchArea: 'Pune', slug: SLUG, upiVpa: `geo${run}@upi`, gstPercentage: 5, indoorTableCount: 4, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' } })
  assert.equal(on.status, 201, JSON.stringify(on))
  owner = (await j('POST', '/auth/login', { body: OWNER })).data
  qr = await tableLinks(API, SLUG, owner.accessToken)
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

describe('Geofence: the owner sets it up', () => {
  it('from Settings on a phone, using the phone’s own location, and it survives a reload', async () => {
    const page = await open('/admin/settings', { at: { ...CAFE, accuracy: 9 }, signedIn: true })
    await page.getByRole('tab', { name: /Ordering and hours/ }).click()
    await page.getByRole('switch', { name: /Only accept orders at the restaurant/ }).click()
    // it cannot be saved without a point
    await page.getByRole('button', { name: /^Save/ }).first().click()
    assert.ok(await page.getByText(/set the location of your restaurant/i).first().isVisible())
    await page.getByRole('button', { name: /use my location/ }).click()
    await page.getByText(/Location read to within 9 m/).waitFor()
    assert.equal(await page.getByPlaceholder('18.536208, 73.893974').inputValue(), '18.536208, 73.893974')
    await page.getByRole('button', { name: /Could I order from here/ }).click()
    await page.getByText(/could order/).waitFor()
    assert.ok(await overflow(page) <= 0, 'no sideways scrolling')
    await page.getByText('Ordering area').first().scrollIntoViewIfNeeded(); await shot(page, 'owner-phone')
    await page.getByRole('button', { name: /^Save/ }).first().click()
    await page.getByText(/saved/i).first().waitFor()
    await page.reload({ waitUntil: 'networkidle' })
    const saved = (await j('GET', `/restaurants/${SLUG}`, { token: owner.accessToken })).data.operations.geofence
    assert.deepEqual(saved, { enabled: true, ...CAFE, radiusMeters: 100, includeTakeaway: true })
    assert.deepEqual(page.problems, [])
  })
  it('the card reads well on a desktop and a tablet, light and dark', async () => {
    for (const [name, viewport, theme] of [['desktop-dark', { width: 1440, height: 900 }, 'dark'], ['desktop-light', { width: 1440, height: 900 }, 'light'], ['tablet-light', { width: 768, height: 1024 }, 'light']]) {
      const page = await open('/admin/settings', { viewport, theme, signedIn: true })
      await page.getByRole('tab', { name: /Ordering and hours/ }).click()
      await page.getByRole('heading', { name: 'Ordering area' }).scrollIntoViewIfNeeded()
      assert.ok(await overflow(page) <= 0); await shot(page, `owner-${name}`)
      await page.context().close()
    }
  })
  it('guests are told the check exists but never where the point is', async () => {
    for (const p of [`/menu/public/${SLUG}`, `/restaurants/${SLUG}`]) {
      const text = JSON.stringify((await j('GET', p)).data)
      assert.match(text, /"geofence":\{"enabled":true/); assert.doesNotMatch(text, /latitude|longitude|18\.536/)
    }
  })
})

describe('Geofence: the guest', () => {
  it('at the table: the order goes through', async () => {
    const page = await open(qr.path('T01'), { at: { latitude: CAFE.latitude + 0.0003, longitude: CAFE.longitude, accuracy: 20 } })
    await toCheckout(page)
    await page.getByText(/takes orders from guests who are there/).waitFor(); await shot(page, 'guest-checkout')
    assert.ok(await overflow(page) <= 0)
    await place(page)
    await page.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), 1)
    assert.deepEqual(page.problems, [])
  })
  it('at home with a photo of the QR code: refused, cart kept, nothing reaches the kitchen', async () => {
    const page = await open(qr.path('T01'), { at: HOME })
    await toCheckout(page); await place(page)
    await page.getByRole('alert').filter({ hasText: /about 4\.\d km away/ }).waitFor(); await shot(page, 'guest-refused')
    assert.equal(await ordersCount(), 1)
    // walking to the restaurant and trying again works
    await page.context().setGeolocation({ ...CAFE, accuracy: 10 }); await place(page)
    await page.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), 2)
  })
  it('location refused: says how to fix it, and the button works again', async () => {
    const page = await open(qr.path('T01'), { at: { ...CAFE, accuracy: 10 }, allow: false })
    await toCheckout(page); await place(page)
    await page.getByRole('alert').filter({ hasText: /Location access is blocked/ }).waitFor(); await shot(page, 'guest-denied')
    assert.ok(await page.getByRole('button', { name: /Place order/ }).isEnabled())
    assert.equal(await ordersCount(), 2)
  })
  it('a very rough position asks for a better one', async () => {
    const page = await open(qr.path('T01'), { at: { ...CAFE, accuracy: 3000 } })
    await toCheckout(page); await place(page)
    await page.getByRole('button', { name: /Checking you’re at the restaurant/ }).waitFor()
    await page.getByRole('alert').filter({ hasText: /precise location/i }).waitFor({ timeout: 15000 })
    assert.equal(await ordersCount(), 2)
  })
  it('an impatient double tap still makes one order', async () => {
    const page = await open(qr.path('T02'), { at: { ...CAFE, accuracy: 10 } })
    await toCheckout(page)
    await page.getByRole('button', { name: /Place order/ }).dblclick()
    await page.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), 3)
  })
  it('the check switched on while the menu was already open: the phone is asked, and the order goes through', async () => {
    assert.equal((await setFence({ enabled: false })).status, 200)
    const page = await open(qr.path('T03'), { at: { ...CAFE, accuracy: 10 } })
    await toCheckout(page)
    assert.equal(await page.getByText(/takes orders from guests who are there/).count(), 0)
    assert.equal((await setFence({ enabled: true })).status, 200)
    await place(page); await page.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), 4)
  })
  it('with the check off nobody is asked for a location', async () => {
    assert.equal((await setFence({ enabled: false })).status, 200)
    const page = await open(qr.path('T04'), {})
    await page.evaluate(() => { navigator.geolocation.watchPosition = () => { throw new Error('asked for a location') } })
    await toCheckout(page); await place(page); await page.waitForURL(/\/order\//)
    assert.equal(await ordersCount(), 5)
    await setFence({ enabled: true })
  })
})

describe('Geofence: around the app, straight to the API', () => {
  const body = async (over = {}) => {
    const item = (await j('GET', `/menu/public/${SLUG}`)).data.items.find((i) => i.isAvailable && !i.modifiers.some((m) => m.isRequired))
    return { restaurantSlug: SLUG, orderType: 'DINE_IN', tableNumber: 'T01', tableKey: qr.key('T01'), paymentMethod: 'PAY_AT_COUNTER', items: [{ menuItemId: item.id, quantity: 1 }], ...over }
  }
  it('skipping the web page does not skip the check', async () => {
    assert.equal((await j('POST', '/orders', { key: `geofence-a-${run}`, body: await body() })).code, 'LOCATION_REQUIRED')
    assert.equal((await j('POST', '/orders', { key: `geofence-b-${run}`, body: await body({ location: { latitude: HOME.latitude, longitude: HOME.longitude, accuracyMeters: 1e9 } }) })).status, 403)
    assert.equal((await j('POST', '/orders', { key: `geofence-c-${run}`, body: await body({ location: { latitude: 'x' } }) })).status, 400)
  })
  it('the outlet’s staff take a walk-in order for a guest without a location', async () => {
    assert.equal((await j('POST', '/orders', { key: `geofence-d-${run}`, token: owner.accessToken, body: await body() })).status, 201)
  })
  it('the console never hands the guest’s position to the outlet', async () => {
    assert.doesNotMatch(JSON.stringify((await j('GET', `/orders?restaurantSlug=${SLUG}`, { token: owner.accessToken })).data), /latitude|accuracyMeters/)
  })
})

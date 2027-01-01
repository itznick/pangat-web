/**
 * Text that is hard to read, on every main screen and dialog, in light and dark (contrast below 3:1; disabled controls are skipped).
 * Needs a RUNNING API with sign-up enabled on a THROWAWAY database, and the web app.
 *   UAT_WEB=http://127.0.0.1:5173 UAT_API=http://localhost:4000/api/v1 node --test test/e2e/contrast.e2e.test.mjs
 */
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { tableLinks } from './support/table-links.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.UAT_PLAYWRIGHT || 'playwright')
const WEB = process.env.UAT_WEB || 'http://127.0.0.1:5173'
const API = process.env.UAT_API || 'http://localhost:4000/api/v1'
const run = Math.random().toString(36).slice(2, 7)
const SLUG = `contrast-${run}`
const PW = 'Str0ng-pass-1'
let qr
let browser, owner, order

const j = async (method, path, { token, body, headers } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: (await r.json().catch(() => ({}))).data }
}

before(async () => {
  const email = `own-${run}@example.com`
  assert.equal((await j('POST', '/auth/onboard', { body: { brandName: `Contrast ${run}`, ownerFullName: 'Rita Owner', mobileNumber: '9876500001', email, password: PW, outletName: 'Contrast Cafe', branchArea: 'Pune', slug: SLUG, upiVpa: `ct${run}@upi`, gstPercentage: 5, indoorTableCount: 3, outdoorTableCount: 0, menuPreset: 'pune_cafe', teamMode: 'solo', kitchenPin: '2468' } })).status, 201)
  owner = (await j('POST', '/auth/login', { body: { email, password: PW } })).data
  const item = (await j('GET', `/menu/public/${SLUG}`)).data.items[0]
  qr = await tableLinks(API, SLUG, owner.accessToken)
  order = (await j('POST', '/orders', { headers: { 'x-idempotency-key': `contrast-${run}` }, body: { restaurantSlug: SLUG, orderType: 'DINE_IN', tableNumber: 'T01', tableKey: qr.key('T01'), paymentMethod: 'PAY_AT_COUNTER', items: [{ menuItemId: item.id, quantity: 1 }] } })).data
  assert.equal((await j('POST', '/inventory/ingredients', { token: owner.accessToken, body: { restaurantId: owner.outlets[0].id, name: 'Milk', unit: 'LITRE', openingStock: 2, minimumStock: 5, costPerUnit: 60 } })).status, 201)
  browser = await chromium.launch()
})
after(async () => { await browser?.close() })

const asAuth = (x) => {
  localStorage.setItem('pangat_access_token', x.accessToken); localStorage.setItem('pangat_user', JSON.stringify(x.user))
  localStorage.setItem('pangat_org', JSON.stringify(x.organization ?? null)); localStorage.setItem('pangat_outlets', JSON.stringify(x.outlets ?? []))
  localStorage.setItem('pangat_active_outlet_slug', x.outlets[0].slug)
}

/** Text whose colour is too close to what is behind it. */
const lowContrast = (page) => page.evaluate(() => {
  // any CSS colour syntax (rgb, oklch, color(srgb ...)) is normalised through a canvas to plain rgba
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })
  const parse = (c) => {
    if (!c || c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data
    return { r, g, b, a: a / 255 }
  }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => {
    const layers = []
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break } }
    let base = { r: 255, g: 255, b: 255 }
    if (!layers.length || layers[layers.length - 1].a < 1) { const root = parse(getComputedStyle(document.body).backgroundColor); if (root && root.a > 0) base = root }
    for (const l of layers.reverse()) base = { r: base.r * (1 - l.a) + l.r * l.a, g: base.g * (1 - l.a) + l.g * l.a, b: base.b * (1 - l.a) + l.b * l.a }
    return base
  }
  const out = []
  // an open dialog dims everything behind it: only the dialog counts then
  const dialogs = [...document.querySelectorAll('[role=dialog]:not([inert])')].filter((d) => d.getBoundingClientRect().width > 0)
  for (const root of dialogs.length ? [dialogs.at(-1)] : [document.body]) {
    for (const el of root.querySelectorAll('*')) {
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
      const box = el.getBoundingClientRect(), cs = getComputedStyle(el)
      if (!box.width || !box.height || cs.visibility === 'hidden' || el.closest('option, [disabled], [aria-disabled=true], .sr-only, svg, script, style')) continue
      if (cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || cs.color === 'rgba(0, 0, 0, 0)') continue // gradient text
      let painted = false
      for (let n = el; n && !painted; n = n.parentElement) { const b = getComputedStyle(n); if (b.backgroundImage !== 'none') painted = true; if (parse(b.backgroundColor).a >= 1) break }
      if (painted) continue // on a gradient or picture: no single background colour to measure
      const fg = parse(getComputedStyle(el).color); if (!fg) continue
      const bg = bgOf(el)
      const mix = { r: bg.r * (1 - fg.a) + fg.r * fg.a, g: bg.g * (1 - fg.a) + fg.g * fg.a, b: bg.b * (1 - fg.a) + fg.b * fg.a }
      const [hi, lo] = [lum(mix), lum(bg)].sort((a, b) => b - a)
      const ratio = (hi + 0.05) / (lo + 0.05)
      if (ratio < 3) out.push(`${(el.textContent || '').trim().slice(0, 28)} (${ratio.toFixed(1)}:1)`)
    }
  }
  return [...new Set(out)].slice(0, 12)
})

/** [screen, path, signed in, buttons that open a dialog there] */
const SCREENS = () => [
  ['landing', '/', false, ['Try it as a guest', 'Start 14 days free']],
  ['menu', qr.path('T01'), false, []],
  ['tracker', `/r/${SLUG}/order/${order.id}?token=${order.trackingToken}`, false, []],
  ['sign in', '/login', false, []],
  ['kitchen', `/kds/${SLUG}`, true, ['Sold out']],
  ['dashboard', '/admin/dashboard', true, ['Walk-in order', 'Sold-out list']],
  ['orders', '/admin/orders', true, ['Cancel']],
  ['tables', '/admin/tables', true, ['Add table', /^T01/, /^T04/]],
  ['dishes', '/admin/menu', true, ['Add dish', 'Categories', 'Import from a sheet', /^Edit/]],
  ['inventory', '/admin/inventory', true, [/Add ingredient/, /Receive/, /^Correct/]],
  ['reports', '/admin/reports', true, []],
  ['feedback', '/admin/feedback', true, []],
  ['subscription', '/admin/subscription', true, []],
  ['settings', '/admin/settings', true, []],
  ['account security', '/account/security', true, []],
]

for (const scheme of ['light', 'dark']) {
  describe(`readable text, ${scheme}`, { concurrency: 3 }, () => {
    for (const name of ['landing', 'menu', 'tracker', 'sign in', 'kitchen', 'dashboard', 'orders', 'tables', 'dishes', 'inventory', 'reports', 'feedback', 'subscription', 'settings', 'account security']) {
      it(name, async () => {
        const [, path, signedIn, buttons] = SCREENS().find((s) => s[0] === name)
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' })
        if (signedIn) await ctx.addInitScript(asAuth, owner)
        const p = await ctx.newPage(), found = []
        const look = async (where) => { for (const t of await lowContrast(p)) found.push(`${where}: ${t}`) }
        await p.goto(WEB + path, { waitUntil: 'networkidle' })
        await p.waitForTimeout(1200)
        await look('page')
        for (const b of buttons) {
          const button = p.getByRole('button', { name: b }).first()
          if (!(await button.count())) { found.push(`no button ${b}`); continue }
          await button.click()
          await p.waitForTimeout(500)
          await look(`dialog ${b}`)
          await p.keyboard.press('Escape')
          await p.waitForTimeout(300)
        }
        await ctx.close()
        assert.deepEqual(found, [])
      })
    }
  })
}

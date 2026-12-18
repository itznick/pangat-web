/**
 * Plan checkout (no browser, no network): the money and wording helpers, and the guarantees the screens must keep.
 *  - the browser never names a price (the dialog sends only a plan code and a coupon code);
 *  - the Razorpay script is loaded only on demand, from Razorpay's own host, and the page's security policy allows exactly that;
 *  - "Request this plan" stays as the fallback while online payment is not set up.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const { rupees, couponSummary, whenCharged, successText, intervalWord } = await import(path.join(root, 'src/features/subscriptions/checkout.ts'))
const fmt = (iso) => `D(${iso.slice(0, 10)})`

describe('money and wording', () => {
  it('shows paise as rupees with Indian grouping and no float drift', () => {
    assert.equal(rupees(118000), '₹1,180.00')
    assert.equal(rupees(82482), '₹824.82')
    assert.equal(rupees(4999000 + 899820), '₹58,988.20')
    assert.equal(rupees(0), '₹0.00')
    assert.equal(rupees(null), '₹0.00')
    assert.equal(rupees(118000, 0), '₹1,180')
  })
  it('describes a coupon in plain words for every shape of coupon', () => {
    const plan = { billingInterval: 'MONTHLY' }
    assert.equal(couponSummary({ plan, coupon: { discountType: 'PERCENT', discountValue: 25, duration: 'ONCE', cycles: 1 } }), '25% off your first payment')
    assert.equal(couponSummary({ plan, coupon: { discountType: 'FLAT', discountValue: 200, duration: 'REPEATING', cycles: 3 } }), '₹200 off your first 3 payments')
    assert.equal(couponSummary({ plan, coupon: { discountType: 'PERCENT', discountValue: 10, duration: 'FOREVER', cycles: null } }), '10% off every month, for as long as you stay')
    assert.equal(couponSummary({ plan: { billingInterval: 'YEARLY' }, coupon: { discountType: 'PERCENT', discountValue: 10, duration: 'FOREVER', cycles: null } }), '10% off every year, for as long as you stay')
    assert.equal(couponSummary({ plan, coupon: null }), null)
  })
  it('says when the first payment happens', () => {
    assert.match(whenCharged({ startAt: null }, fmt), /charged today/)
    const later = whenCharged({ startAt: '2026-12-15T00:00:00Z' }, fmt)
    assert.match(later, /D\(2026-12-15\)/)
    assert.match(later, /nothing is charged/i)
  })
  it('never claims a plan is active when it is not', () => {
    assert.match(successText({ activated: true, scheduled: false, startAt: null }, fmt), /active/)
    assert.match(successText({ activated: false, scheduled: true, startAt: '2026-12-15T00:00:00Z' }, fmt), /starts on D\(2026-12-15\)/)
    const waiting = successText({ activated: false, scheduled: false, startAt: null }, fmt)
    assert.doesNotMatch(waiting, /is active/)
    assert.match(waiting, /confirming/)
  })
  it('names the billing period', () => {
    assert.equal(intervalWord('MONTHLY'), 'month')
    assert.equal(intervalWord('YEARLY'), 'year')
  })
})

describe('what the screens may send and load', () => {
  const dialog = read('src/features/subscriptions/components/CheckoutDialog.tsx')
  const api = read('src/lib/api.ts')
  const rz = read('src/features/subscriptions/razorpay.ts')
  const page = read('src/features/subscriptions/pages/AdminSubscriptionPage.tsx')
  const netlify = read('netlify.toml')

  it('the checkout calls carry a plan code and a coupon code, never an amount', () => {
    const block = api.slice(api.indexOf('checkoutConfig:'), api.indexOf('adminAssign:'))
    assert.match(block, /\/subscriptions\/checkout\/quote/)
    assert.match(block, /\/subscriptions\/checkout'/)
    assert.match(block, /\/subscriptions\/checkout\/verify/)
    assert.doesNotMatch(block, /amount|price|total/i, 'no money value is ever sent')
    assert.doesNotMatch(dialog, /amount:|totalPaise:\s*q/)
  })
  it('the Razorpay script is loaded only on demand, from Razorpay, and never at page load', () => {
    assert.match(rz, /https:\/\/checkout\.razorpay\.com\/v1\/checkout\.js/)
    assert.doesNotMatch(read('index.html'), /razorpay/i)
    assert.match(rz, /document\.createElement\('script'\)/)
  })
  it('the security policy opens only what Razorpay needs', () => {
    const csp = netlify.match(/Content-Security-Policy = "([^"]+)"/)[1]
    assert.match(csp, /script-src [^;]*https:\/\/checkout\.razorpay\.com/)
    assert.match(csp, /frame-src https:\/\/api\.razorpay\.com https:\/\/checkout\.razorpay\.com/)
    assert.doesNotMatch(csp, /unsafe-eval/)
    assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/)
    assert.match(csp, /object-src 'none'/)
  })
  it('netlify.toml is valid TOML: no double-quoted value contains an unescaped double quote (this once broke the deploy)', () => {
    for (const [i, line] of netlify.split('\n').entries()) {
      const m = line.match(/^\s*[A-Za-z0-9_.-]+\s*=\s*"(.*)"\s*$/)
      if (!m) continue
      assert.doesNotMatch(m[1].replace(/\\"/g, ''), /"/, `line ${i + 1}: use a single-quoted TOML string when the value contains double quotes`)
    }
    assert.match(netlify, /Permissions-Policy = '[^']*payment=\(self "https:\/\/api\.razorpay\.com"/)
  })
  it('"Request this plan" is still the fallback while online payment is off, and only the owner can choose a plan', () => {
    assert.match(page, /Request this plan/)
    assert.match(page, /online \? setPaying\(p\) : void requestPlan\(p\)/)
    assert.match(page, /canChoose=\{isOwner\}/)
  })
  it('the dialog waits for the server before saying a plan is active', () => {
    assert.match(dialog, /verifyCheckout/)
    assert.match(dialog, /checkoutStatus/)
    assert.match(dialog, /!status\.activated && !status\.scheduled/)
  })
})

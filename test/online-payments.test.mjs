/**
 * Restaurants taking online payments through their own Razorpay account (no browser, no network): wording helpers, and the
 * guarantees the screens must keep.
 *  - the guest's browser sends only an order id and the private tracking token, never an amount, and never in the URL;
 *  - "paid" is only ever shown after the server confirmed it;
 *  - online payment is offered at checkout and on the order page only when the server says so;
 *  - the owner is told in plain words what connecting does (Razorpay hosts the KYC) and every failure reason has wording.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const { connectErrorText, activationLabel, CONNECT_STEPS } = await import(path.join(root, 'src/features/admin/settings/onlinePayments.ts'))

describe('wording', () => {
  it('every reason the API can give for a failed connection has its own plain sentence', () => {
    for (const r of ['invalid_state', 'denied', 'rejected', 'missing_code', 'token_exchange_failed', 'account_in_use', 'unavailable']) {
      const t = connectErrorText(r)
      assert.ok(t.length > 20 && !/undefined|\[object/.test(t), r)
      assert.notEqual(t, connectErrorText('something_new'), `${r} is not the generic message`)
    }
    assert.match(connectErrorText('something_new'), /could not connect/i)
    assert.match(connectErrorText(null), /could not connect/i)
    assert.match(connectErrorText('account_in_use'), /another Pangat account/)
  })
  it('Razorpay\'s verification states read as what they mean for the owner', () => {
    assert.deepEqual(activationLabel('activated'), { label: 'Approved by Razorpay', tone: 'good' })
    assert.equal(activationLabel('under_review').tone, 'warn')
    assert.equal(activationLabel('needs_clarification').tone, 'warn')
    assert.equal(activationLabel('suspended').tone, 'bad')
    assert.equal(activationLabel('rejected').tone, 'bad')
    assert.equal(activationLabel('unknown').tone, 'good', 'an already-approved merchant never gets an event: unknown is not a problem')
    assert.equal(activationLabel(null).label, 'Connected')
  })
  it('the steps before connecting say that Razorpay hosts the KYC and Pangat never sees documents', () => {
    const text = CONNECT_STEPS.join(' ')
    assert.match(text, /KYC/)
    assert.match(text, /never sees your documents/)
    assert.match(text, /settles to your bank/)
  })
})

describe('what the screens send and show', () => {
  const api = read('src/lib/api.ts')
  const card = read('src/features/diner/PayOnlineCard.tsx')
  const tracking = read('src/features/diner/components/OrderTrackingView.tsx')
  const checkout = read('src/features/diner/components/CheckoutDrawer.tsx')
  const settings = read('src/features/admin/settings/OnlinePayments.tsx')
  const page = read('src/features/admin/pages/AdminSettingsPage.tsx')

  it('the guest\'s calls carry the order id and tracking token in the BODY, never an amount, never the URL', () => {
    const block = api.slice(api.indexOf('startOnline:'), api.indexOf('// Leads'))
    assert.match(block, /post\('\/online-payments\/create', \{ orderId, token \}\)/)
    assert.match(block, /post\('\/online-payments\/verify', \{ orderId, token, \.\.\.r \}\)/)
    assert.doesNotMatch(block, /params|\?token|amount|total/i)
    assert.match(card, /api\.payments\.startOnline\(orderId, token\)/, 'only the order id and token go to the server to start')
    assert.match(card, /api\.payments\.verifyOnline\(orderId, token, paid\)/, 'only what Razorpay returned goes to the server to verify')
  })
  it('the payment window gets only the restaurant\'s PUBLIC key from the server', () => {
    assert.match(card, /key: s\.keyId/)
    assert.doesNotMatch(card + settings, /access_token|client_secret|refresh_token/i)
  })
  it('the order only becomes "paid" in the UI after the server confirmed it', () => {
    assert.match(card, /if \(r\.paid\)/)
    assert.match(card, /verifyOnline/)
    assert.match(card, /r\.pending/)
    const paidAt = card.indexOf('onPaid()')
    assert.ok(paidAt > card.indexOf('if (r.paid)'), 'onPaid is only called inside the confirmed branch')
  })
  it('online payment is offered only when the outlet offers it, and only for an open, unpaid order', () => {
    assert.match(checkout, /m === "ONLINE" \? ops\.payments\.online/)
    assert.match(checkout, /\{ops\.payments\.online && \(/)
    assert.match(tracking, /order\.paymentStatus === "PENDING" && order\.orderStatus !== "CANCELLED" && order\.onlinePayment\?\.available/)
  })
  it('only the owner can connect or disconnect; a manager may switch the outlet on; a disconnect asks first', () => {
    assert.match(settings, /isOwner \? \(\s*<button[^>]*onClick=\{\(\) => void connect\(\)\}/)
    assert.match(settings, /Only the owner can connect a Razorpay account/)
    assert.match(settings, /confirmDisconnect/)
    assert.match(settings, /canManage \?/)
    assert.match(page, /OnlinePaymentsCard isOwner=\{isOwner\} canManage=\{canManage\}/)
  })
  it('returning from Razorpay shows the result once and cleans the address', () => {
    assert.match(page, /setParams\(\{\}, \{ replace: true \}\)/)
    assert.match(page, /payments=|"payments"/)
  })
  it('a refund of an online payment is offered only for orders paid online', () => {
    const orders = read('src/features/admin/pages/AdminOrdersPage.tsx')
    assert.match(orders, /refundOrder\?\.paymentMethod === "ONLINE" && <option value="RAZORPAY">/)
  })
  it('new outlets have online payment OFF by default', () => {
    assert.match(read('src/features/admin/settings/operations.ts'), /payments: \{ upi: true, payAtCounter: true, cod: true, online: false \}/)
  })
})

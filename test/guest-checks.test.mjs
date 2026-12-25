/** Table links and what the phone remembers about a confirmed guest. No browser and no server needed. */
import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { guestMenuPath } from '../src/lib/tableLink.ts'
import { clearPass, isIndianMobile, loadPass, loadSentCode, maskMobile, mobileDigits, savePass, saveSentCode } from '../src/lib/guestPass.ts'

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) } }
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

describe('table links', () => {
  it('carry the secret part of the QR code when there is one, and are the plain menu without a table', () => {
    assert.equal(guestMenuPath('cafe', 'T01', 'ab-C_9'), '/r/cafe/t/T01?k=ab-C_9')
    assert.equal(guestMenuPath('cafe', 'T01'), '/r/cafe/t/T01')
    assert.equal(guestMenuPath('cafe', 'VIP 1/2', 'k'), '/r/cafe/t/VIP%201%2F2?k=k')
    assert.equal(guestMenuPath('cafe', null, 'k'), '/r/cafe/t/takeaway')
  })
  it('are built in one place only, so no screen can print a card without its code', () => {
    for (const f of ['features/admin/components/qr/QrKitModal.tsx', 'features/admin/AdminLayout.tsx', 'features/diner/components/OrderTrackingView.tsx', 'features/onboarding/components/PrintableQrKitModal.tsx', 'features/super-admin/pages/RestaurantProfilePage.tsx']) assert.doesNotMatch(src(f), /`[^`]*\/t\/\$\{/, f)
  })
})

describe('a confirmed guest is remembered on this phone', () => {
  const pass = { token: 'a.b', phone: '9876543210', email: 'a@b.com', expiresAt: new Date(Date.now() + 3600_000).toISOString() }
  beforeEach(() => { globalThis.localStorage = memory(); globalThis.sessionStorage = memory() })
  it('for that restaurant only, until it expires or they say "not you"', () => {
    savePass('Cafe', pass)
    assert.deepEqual(loadPass('cafe'), pass); assert.equal(loadPass('other'), null)
    assert.equal(loadPass('cafe', Date.now() + 3601_000), null)
    clearPass('cafe'); assert.equal(loadPass('cafe'), null)
  })
  it('a code on its way survives a reload while the guest reads the email, but not for longer than the code lives', () => {
    const sent = { phone: pass.phone, email: pass.email, sentAt: Date.now() }
    saveSentCode('cafe', sent); assert.deepEqual(loadSentCode('cafe'), sent)
    assert.equal(loadSentCode('cafe', Date.now() + 9.5 * 60_000), null)
    saveSentCode('cafe', null); assert.equal(loadSentCode('cafe'), null)
  })
  it('garbage or blocked storage means "ask again", never a crash', () => {
    for (const v of ['{', 'null', '1', '[]', '{"token":5}', '{"token":"x","phone":"9","email":"e"}']) { localStorage.setItem('pangat_guest_pass:cafe', v); assert.equal(loadPass('cafe'), null, v) }
    globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
    savePass('cafe', pass); clearPass('cafe'); assert.equal(loadPass('cafe'), null)
  })
  it('mobile numbers: pasted forms, validity, and what is shown on screen', () => {
    for (const s of ['+91 98765 43210', '098765 43210', '98765-43210', '919876543210']) assert.equal(mobileDigits(s), '9876543210', s)
    assert.ok(isIndianMobile('9876543210')); for (const s of ['1234567890', '98765', '']) assert.ok(!isIndianMobile(s), s)
    assert.equal(maskMobile('9876543210'), '••••••3210')
  })
})

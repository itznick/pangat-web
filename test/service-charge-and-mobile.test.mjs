// The optional service charge (CCPA guidelines, 4 July 2022; Delhi High Court, 28 March 2025) and the phone / tablet pass (T-068).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { billTotals } from '../src/lib/money.ts'
import { isoDay, dayStartIso, dayEndIso } from '../src/features/super-admin/format.ts'

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

describe('Service charge is optional', () => {
  it('a bill without the charge is food + GST (+ delivery); choosing it adds the charge and GST on it, as the server prices it', () => {
    assert.deepEqual(billTotals(40000, 5, 0, 30), { subtotal: 400, gst: 21.5, serviceCharge: 0, deliveryFee: 30, total: 451.5 })
    assert.deepEqual(billTotals(40000, 5, 10, 30), { subtotal: 400, gst: 23.5, serviceCharge: 40, deliveryFee: 30, total: 493.5 })
  })
  it('checkout starts with the charge off and sends it only when the guest ticks it', () => {
    const menu = src('features/diner/DinerMenuPage.tsx')
    assert.match(menu, /const \[addServiceCharge, setAddServiceCharge\] = useState\(false\)/)
    assert.match(menu, /addServiceCharge: data\.addServiceCharge === true \? true : undefined/)
    const co = src('features/diner/components/CheckoutDrawer.tsx')
    assert.match(co, /offersServiceCharge && addServiceCharge \? serviceChargePercentage : 0/)
    assert.match(co, /type="checkbox"[\s\S]{0,80}checked=\{addServiceCharge\}/)
  })
  it('the cart pill shows the same total as checkout', () => {
    assert.match(src('features/diner/DinerMenuPage.tsx'), /serviceChargePercentage=\{addServiceCharge \? restaurant\.serviceChargePercentage : 0\}/)
  })
  it('a staff walk-in order adds it only when the guest asked', () => {
    const d = src('features/admin/pages/AdminDashboardPage.tsx')
    assert.match(d, /const \[addService, setAddService\] = useState\(false\)/)
    assert.match(d, /addService && servicePct > 0 \? \{ addServiceCharge: true \} : \{\}/)
  })
  it('staff and guest can change it only while the bill is unpaid, as the server allows', () => {
    const t = src('features/admin/components/ServiceChargeToggle.tsx')
    assert.match(t, /serviceChargeChangeable/)
    assert.match(t, /billNumber/)
    assert.match(src('lib/api.ts'), /setServiceCharge: \(id: string, include: boolean, token\?: string\)/)
  })
  it('GST is listed after the charges it is worked out on', () => {
    const co = src('features/diner/components/CheckoutDrawer.tsx')
    assert.ok(co.indexOf('<BillLine label={`GST (') > co.indexOf('Add {serviceChargePercentage}% service charge'))
    const tv = src('features/diner/components/OrderTrackingView.tsx')
    assert.ok(tv.indexOf('<span>GST</span>') > tv.indexOf('<ServiceChargeLine order'))
  })
})

describe('Phone and tablet pass (T-068)', () => {
  it('form fields are 16px on every phone and touch screen, so iOS never zooms (not only inside .df)', () => {
    const css = src('index.css')
    assert.match(css, /@media \(max-width: 767px\), \(hover: none\) and \(pointer: coarse\) \{\n  :is\(input/)
    assert.doesNotMatch(css, /\.df :is\(input:not/)
  })
  it('dialogs and the table drawer are drawn on <body>, above the console side rail', () => {
    assert.match(src('components/ui/dialog.tsx'), /createPortal\(/)
    assert.match(src('features/admin/components/dashboard/TableDrawer.tsx'), /createPortal\(/)
  })
  it('clearing a table never marks unpaid bills as paid', () => {
    const t = src('features/admin/components/dashboard/TableDrawer.tsx')
    assert.match(t, /Settle the unpaid bills before clearing this table/)
    assert.doesNotMatch(t, /if \(o\.paymentStatus !== "PAID"\) \{\s*await settleOrder/)
  })
  it('Mark Paid shows only for unpaid bills, and cashiers do not get buttons the API refuses', () => {
    const o = src('features/admin/pages/AdminOrdersPage.tsx')
    assert.match(o, /const canMarkPaid = \(o: \{ paymentStatus\?: string \}\) => o\.paymentStatus === "PENDING" \|\| o\.paymentStatus === "FAILED"/)
    assert.match(o, /const canMoveOrders = staffRole !== "CASHIER"/)
    assert.doesNotMatch(o, /\.toFixed\(0\)/)
  })
  it('a ready ticket stops its timer on the kitchen screen', () => {
    assert.match(src('stores/useKdsStore.ts'), /nextStatus === 'READY' \? \{ readyAt: new Date\(\)\.toISOString\(\) \}/)
  })
  it('platform admin buttons inside forms never submit by accident', () => {
    const kit = src('features/super-admin/ui/kit.tsx')
    assert.doesNotMatch(kit, /<button(?![^>]*type=)[^>]*>/)
    assert.match(src('features/super-admin/pages/CommunicationsPage.tsx'), /if \(!valid \|\| busy\) return/)
  })
  it('editing a plan does not send its code (the API refuses it)', () => {
    assert.match(src('features/super-admin/pages/SubscriptionsPage.tsx'), /if \(!plan\) body\.code =/)
  })
  it('date filters use the local day, not the UTC one', () => {
    const d = new Date(2026, 11, 20, 1, 0) // 1 AM local
    assert.equal(isoDay(d), '2026-12-20')
    assert.equal(new Date(dayStartIso('2026-12-20')).getTime(), new Date(2026, 11, 20, 0, 0, 0, 0).getTime())
    assert.equal(new Date(dayEndIso('2026-12-20')).getTime(), new Date(2026, 11, 20, 23, 59, 59, 999).getTime())
    assert.equal(dayStartIso(''), undefined)
  })
})

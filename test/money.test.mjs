import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { billTotals, linePaise, toPaise, rupees } from '../src/lib/money.ts'

// The server's bill maths (pangat-api src/orders/order-pricing.ts computeTotals), copied here as the reference:
// GST is on food + service charge + delivery fee (T-097)
const serverTotal = (subtotalPaise, gst, svc, deliveryPaise = 0) => {
  const s = Math.round((subtotalPaise * svc) / 100)
  const g = Math.round(((subtotalPaise + s + deliveryPaise) * gst) / 100)
  return (subtotalPaise + g + s + deliveryPaise) / 100
}

describe('T-095: the cart total equals the bill to the paisa', () => {
  it('Rs 42.30 at 5% GST shows 44.42, as the bill does', () => {
    assert.equal(billTotals(toPaise(42.3), 5, 0).total, 44.42)
  })
  it('charges GST on the service charge and the delivery fee too (T-097)', () => {
    // Rs 400 food, 10% service (40), Rs 30 delivery: 5% of 470 = 23.50
    assert.deepEqual(billTotals(40000, 5, 10, 30), { subtotal: 400, gst: 23.5, serviceCharge: 40, deliveryFee: 30, total: 493.5 })
    assert.equal(billTotals(40000, 5, 10, 30).total, serverTotal(40000, 5, 10, 3000))
  })
  it('matches the server for every subtotal up to Rs 2,000 (paise steps of 7) at common GST and service rates', () => {
    for (let p = 0; p <= 200000; p += 7) {
      for (const gst of [2.5, 5, 12, 18]) for (const svc of [0, 5, 7.5, 10]) {
        assert.equal(billTotals(p, gst, svc).total, serverTotal(p, gst, svc), `subtotal ${p} paise, GST ${gst}, service ${svc}`)
      }
    }
  })
  it('prices a line with add-ons in paise, never rounding a line to whole rupees', () => {
    assert.equal(linePaise(149.5, [40.5, 15.25, 20], 2), 45050)
    assert.equal(rupees(450.5), '450.50')
  })
})

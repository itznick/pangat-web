/**
 * Money in whole paise, the same maths the server uses for the bill (order-pricing.ts on the API): every amount is
 * turned into paise once, percentages are rounded half-up to the paisa, and totals are sums of paise. This keeps the
 * cart total equal to the bill to the paisa (T-095).
 */
export function toPaise(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0
}

export const fromPaise = (paise: number): number => Math.round(paise) / 100

export function percentOfPaise(amountPaise: number, percent: unknown): number {
  const pct = Number(percent)
  if (!Number.isFinite(pct) || pct < 0) return 0
  return Math.round((amountPaise * pct) / 100)
}

/** One cart line: (dish price + each add-on price) x quantity, in paise. */
export function linePaise(price: unknown, addOnPrices: unknown[], quantity: unknown): number {
  const unit = toPaise(price) + addOnPrices.reduce<number>((s, p) => s + toPaise(p), 0)
  const qty = Math.max(0, Math.floor(Number(quantity) || 0))
  return unit * qty
}

export interface BillTotals {
  subtotal: number
  gst: number
  serviceCharge: number
  deliveryFee: number
  total: number
}

/**
 * The bill, as the server prices it: GST is on food + service charge + delivery fee, because both charges are part of the
 * taxable value (CGST Act, section 15; T-097).
 */
export function billTotals(subtotalPaise: number, gstPercent: unknown, serviceChargePercent: unknown, deliveryFeeRupees: unknown = 0): BillTotals {
  const servicePaise = percentOfPaise(subtotalPaise, serviceChargePercent)
  const deliveryPaise = toPaise(deliveryFeeRupees)
  const gstPaise = percentOfPaise(subtotalPaise + servicePaise + deliveryPaise, gstPercent)
  return {
    subtotal: fromPaise(subtotalPaise),
    gst: fromPaise(gstPaise),
    serviceCharge: fromPaise(servicePaise),
    deliveryFee: fromPaise(deliveryPaise),
    total: fromPaise(subtotalPaise + gstPaise + servicePaise + deliveryPaise),
  }
}

/** Rupees with paise, as the bill prints them: 44.42 → "44.42", 30 → "30.00". */
export const rupees = (amount: number): string => (Math.round(amount * 100) / 100).toFixed(2)

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const paise = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** An amount for a screen: "₹1,24,500" when it is whole rupees, "₹913.50" when it is not. Never one decimal. */
export function inr(amount: number | string | null | undefined): string {
  const n = Math.round(Number(amount ?? 0) * 100) / 100 || 0
  const text = (Number.isInteger(n) ? whole : paise).format(Math.abs(n))
  return `${n < 0 ? '-' : ''}₹${text}`
}

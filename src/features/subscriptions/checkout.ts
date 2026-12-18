// Pure helpers for the plan checkout dialog: money and wording only (no React, no network), so they can be unit-tested.

/** Paise → "₹1,180.00". The API speaks paise everywhere so no rounding happens in the browser. */
export const rupees = (paise: number | null | undefined, decimals = 2) =>
  `₹${((paise ?? 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`

type Interval = 'MONTHLY' | 'YEARLY'
export const intervalWord = (i: Interval) => (i === 'YEARLY' ? 'year' : 'month')

interface QuoteLike {
  discountPaise: number
  coupon: { discountType: 'PERCENT' | 'FLAT'; discountValue: number; duration: 'ONCE' | 'REPEATING' | 'FOREVER'; cycles: number | null } | null
  plan: { billingInterval: Interval }
  startAt: string | null
}

/** "25% off your first payment", "₹200 off your first 3 payments", "10% off for as long as you stay". */
export function couponSummary(q: Pick<QuoteLike, 'coupon' | 'plan'>): string | null {
  const c = q.coupon
  if (!c) return null
  const amount = c.discountType === 'PERCENT' ? `${c.discountValue}%` : `₹${c.discountValue.toLocaleString('en-IN')}`
  const unit = q.plan.billingInterval === 'YEARLY' ? 'year' : 'month'
  if (c.duration === 'FOREVER') return `${amount} off every ${unit}, for as long as you stay`
  const n = c.cycles ?? 1
  return n === 1 ? `${amount} off your first payment` : `${amount} off your first ${n} payments`
}

/** When money is first taken, in words an owner understands. */
export function whenCharged(q: Pick<QuoteLike, 'startAt'>, fmt: (iso: string) => string): string {
  return q.startAt ? `Your first payment is on ${fmt(q.startAt)}. Until then nothing is charged and your current plan continues.` : 'You are charged today and the new plan starts straight away.'
}

/** Words for the result of a confirmed payment. */
export function successText(s: { activated: boolean; scheduled: boolean; startAt: string | null }, fmt: (iso: string) => string): string {
  if (s.activated) return 'Payment received. Your plan is active.'
  if (s.scheduled && s.startAt) return `All set. Your new plan starts on ${fmt(s.startAt)}; nothing is charged before then.`
  return 'Payment received. We are confirming it with the bank; your plan will switch on within a few minutes.'
}

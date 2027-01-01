import { inr } from "@/lib/money"
import { Banknote, Hourglass, Smartphone } from "lucide-react"
import { useAdminStore } from "@/stores/useAdminStore"

/** How today's guests paid. */
export function PaymentBreakdownWidget() {
  const orders = useAdminStore((s) => s.activeOrders)

  // Helper: compute net collected amount accounting for any partial refunds
  const getOrderNetSettled = (o: { totalAmount?: number | string; refundAmount?: number | string }) =>
    Math.max(0, Number(o.totalAmount || 0) - Number(o.refundAmount || 0))

  const isCollected = (status?: string) => status === "PAID" || status === "PARTIALLY_REFUNDED"

  // Compute breakdown from live order feed
  const upiOrders = orders.filter(
    (o) => isCollected(o.paymentStatus) && (o.paymentMethod === "UPI_INSTANT" || o.paymentMethod === "ONLINE")
  )
  const counterOrders = orders.filter(
    (o) => isCollected(o.paymentStatus) && (o.paymentMethod === "PAY_AT_COUNTER" || o.paymentMethod === "COD")
  )
  const pendingOrders = orders.filter((o) => o.paymentStatus === "PENDING")
  const failedOrders = orders.filter((o) => o.paymentStatus === "FAILED")

  const upiTotal = upiOrders.reduce((s, o) => s + getOrderNetSettled(o), 0)
  const counterTotal = counterOrders.reduce((s, o) => s + getOrderNetSettled(o), 0)
  const pendingTotal = pendingOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0)
  const rows = [
    { label: "UPI or online", amount: upiTotal, count: upiOrders.length, icon: Smartphone, bar: "bg-leaf" },
    { label: "Cash or counter", amount: counterTotal, count: counterOrders.length, icon: Banknote, bar: "bg-neel" },
    { label: "Not paid yet", amount: pendingTotal, count: pendingOrders.length, icon: Hourglass, bar: "bg-haldi" },
  ]
  const most = Math.max(...rows.map((r) => r.amount), 1)

  return (
    <section className="rounded-3xl bg-surface-low p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-heading text-xl font-semibold leading-[26px]">How guests paid today</h2>
        <p className="text-[15px] leading-5 text-ink-2">Collected <b className="font-semibold tabular-nums text-ink">{inr(upiTotal + counterTotal)}</b></p>
      </div>
      <ul className="mt-4 space-y-4">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3 text-base leading-6">
              <span className="flex min-w-0 items-center gap-2.5"><r.icon aria-hidden className="h-5 w-5 shrink-0 text-ink-2" /> <span>{r.label} <span className="text-sm text-ink-2">{r.count} order{r.count === 1 ? "" : "s"}</span></span></span>
              <span className="shrink-0 font-semibold tabular-nums">{inr(r.amount)}</span>
            </div>
            <div aria-hidden className="mt-1.5 h-2.5 rounded-full bg-surface-high">{r.amount > 0 && <div className={`h-full min-w-2.5 rounded-full ${r.bar}`} style={{ width: `${(r.amount / most) * 100}%` }} />}</div>
          </li>
        ))}
      </ul>
      {failedOrders.length > 0 && (
        <p className="mt-4 text-[15px] font-semibold leading-5 text-kokum">{failedOrders.length} payment{failedOrders.length !== 1 ? "s" : ""} failed. Check {failedOrders.length !== 1 ? "them" : "it"} on the Orders page.</p>
      )}
    </section>
  )
}

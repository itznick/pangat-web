import { BadgeCheck, Mail, Phone } from "lucide-react"
import type { Order } from "@/types/domain"

/** Who placed the order, for the owner, manager and cashier (the kitchen never receives this). Not part of the printed bill. */
export function WhoOrdered({ order }: { order: Order }) {
  if (!order.customerPhone && !order.customerEmail) return null
  const link = "inline-flex min-h-9 min-w-0 items-center gap-2 text-[13px] font-medium text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-100"
  return (
    <section aria-label="Who ordered" className="mx-5 mt-5 rounded-xl border border-zinc-200 bg-white p-3.5 print:hidden dark:border-zinc-800 dark:bg-zinc-950">
      <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Who ordered{order.customerName ? `: ${order.customerName}` : ""}</h3>
      <div className="mt-1 flex flex-col">
        {order.customerPhone && <a href={`tel:+91${order.customerPhone.slice(-10)}`} className={link}><Phone className="h-3.5 w-3.5 shrink-0 text-zinc-500" /> <span className="tabular-nums">{order.customerPhone}</span></a>}
        {order.customerEmail && <a href={`mailto:${order.customerEmail}`} className={link}><Mail className="h-3.5 w-3.5 shrink-0 text-zinc-500" /> <span className="truncate">{order.customerEmail}</span></a>}
      </div>
      {order.contactVerifiedAt && order.contactChannel === "EMAIL" && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"><BadgeCheck className="h-3.5 w-3.5 shrink-0" /> Email confirmed with a code. The mobile number is as typed by the guest.</p>
      )}
    </section>
  )
}

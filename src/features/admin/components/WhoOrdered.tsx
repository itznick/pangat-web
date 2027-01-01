import { BadgeCheck, Mail, Phone } from "lucide-react"
import type { Order } from "@/types/domain"

/** Who placed the order, for the owner, manager and cashier (the kitchen never receives this). Not part of the printed bill. */
export function WhoOrdered({ order }: { order: Order }) {
  if (!order.customerPhone && !order.customerEmail) return null
  const link = "inline-flex min-h-11 min-w-0 items-center gap-2.5 text-base font-semibold text-leaf underline-offset-4 hover:underline"
  return (
    <section aria-label="Who ordered" className="mx-5 mt-5 rounded-[20px] bg-surface-mid p-4 print:hidden">
      <h3 className="text-[15px] font-semibold">Who ordered{order.customerName ? `: ${order.customerName}` : ""}</h3>
      <div className="mt-1 flex flex-col">
        {order.customerPhone && <a href={`tel:+91${order.customerPhone.slice(-10)}`} className={link}><Phone className="h-5 w-5 shrink-0" /> <span className="tabular-nums">{order.customerPhone}</span></a>}
        {order.customerEmail && <a href={`mailto:${order.customerEmail}`} className={link}><Mail className="h-5 w-5 shrink-0" /> <span className="truncate">{order.customerEmail}</span></a>}
      </div>
      {order.contactVerifiedAt && order.contactChannel === "EMAIL" && (
        <p className="mt-1 flex items-center gap-1.5 text-sm leading-5 text-ink-2"><BadgeCheck className="h-5 w-5 shrink-0" /> Email confirmed with a code. The mobile number is as typed by the guest.</p>
      )}
    </section>
  )
}

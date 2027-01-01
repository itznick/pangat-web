import { useAuthStore } from "@/stores/useAuthStore"
import { canHandOver } from "@/lib/orderStage"
import { memo, useState } from "react"
import { Clock, MapPin, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { KnownStatus, ORDER_STATUS } from "@/components/ui/status"
import { cn } from "@/lib/utils"
import type { Order, OrderStatus } from "@/types/domain"
import { useTicketTimer } from "@/hooks/useTicketTimer"
import { useKdsStore } from "@/stores/useKdsStore"

interface KDSTicketCardProps {
  ticket: Order
  onAdvance: (ticketId: string) => void
  onArchive: (ticketId: string) => void
  onSendBack?: (ticketId: string, targetStatus: OrderStatus, reason: string) => void
}

/** The one button on a ticket, by stage. Same place every time, so the hand learns it. */
const NEXT: Partial<Record<OrderStatus, string>> = { RECEIVED: "Start cooking", PREPARING: "Mark ready", DISPATCHED: "Delivered" }

function KDSTicketCardBase({ ticket, onAdvance, onArchive, onSendBack }: KDSTicketCardProps) {
  const mayHandOver = canHandOver(useAuthStore((s) => s.user?.role))
  const prepTarget = useKdsStore((s) => s.prepTargetMinutes)
  const done = ticket.orderStatus === "READY" || ticket.orderStatus === "DISPATCHED"
  const timer = useTicketTimer(ticket.createdAt, { endAt: done ? ticket.readyAt ?? undefined : undefined, prepTargetMinutes: prepTarget })
  const [showSendBackModal, setShowSendBackModal] = useState(false)
  const [sendBackReason, setSendBackReason] = useState("")

  const isDelivery = ticket.orderType === "DELIVERY"
  const isTakeaway = ticket.orderType === "TAKEAWAY"

  const handleAction = () => {
    if (ticket.orderStatus === "READY") {
      if (isDelivery) {
        onAdvance(ticket.id) // READY -> DISPATCHED
      } else {
        onArchive(ticket.id) // READY -> COMPLETED
      }
    } else {
      onAdvance(ticket.id)
    }
  }

  const handleSendBackConfirm = () => {
    if (!sendBackReason.trim()) return
    let target: OrderStatus = "RECEIVED"
    if (ticket.orderStatus === "READY") {
      target = "PREPARING"
    } else if (ticket.orderStatus === "DISPATCHED") {
      target = "READY"
    }
    onSendBack?.(ticket.id, target, sendBackReason.trim())
    setShowSendBackModal(false)
    setSendBackReason("")
  }

  const canSendBack =
    (ticket.orderStatus === "PREPARING" ||
      ticket.orderStatus === "READY" ||
      ticket.orderStatus === "DISPATCHED") &&
    !!onSendBack

  const token = ticket.id.slice(-3).toUpperCase()
  const place = isTakeaway ? "Takeaway" : isDelivery ? "Delivery" : ticket.tableNumber || "No table"
  const nextLabel = ticket.orderStatus === "READY" ? (isDelivery ? "Send out" : isTakeaway ? "Handed over" : "Served") : NEXT[ticket.orderStatus]
  const wait = timer.elapsedMinutes < 1 ? "Just now" : timer.elapsedMinutes < 60 ? `${timer.elapsedMinutes} min` : `${Math.floor(timer.elapsedMinutes / 60)} h ${timer.elapsedMinutes % 60} min`

  return (
    <article
      data-order-id={ticket.id}
      className={cn("flex flex-col gap-3 rounded-[20px] bg-surface-low p-4", timer.isOverdue && "ring-[3px] ring-inset ring-kokum")}
    >
      <header>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="min-w-0 break-words font-heading text-[28px] font-bold leading-8">{place}</h3>
          <span className="shrink-0 text-base tabular-nums text-ink-2">#{token}</span>
        </div>
        <p className={cn("mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-semibold leading-6 tabular-nums", timer.isOverdue ? "text-kokum" : timer.isWarning ? "text-on-haldi-soft" : "text-ink-2")}>
          <Clock className="h-5 w-5 shrink-0" />
          <span>{timer.frozen ? (timer.elapsedMinutes < 1 ? "Ready in under a minute" : `Ready in ${wait}`) : timer.isOverdue ? `Late. ${wait}` : wait}</span>
          {(isTakeaway || isDelivery) && ticket.customerName && <span className="min-w-0 break-words font-normal">{ticket.customerName}</span>}
          {ticket.orderStatus === "DISPATCHED" && <KnownStatus of={ORDER_STATUS} status="DISPATCHED" />}
        </p>
      </header>

      {isDelivery && ticket.deliveryAddress && (
        <div className="flex items-start gap-2 text-base leading-[22px] text-ink-2">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <p className="line-clamp-3 break-words">{ticket.deliveryAddress}</p>
            {ticket.deliveryInstructions && <p className="break-words">{ticket.deliveryInstructions}</p>}
          </div>
        </div>
      )}

      <ul className="flex-1 space-y-2.5">
        {ticket.items.map((item, idx) => (
          <li key={idx} className="grid grid-cols-[auto_1fr] gap-x-2.5 text-[19px] font-semibold leading-[26px]">
            <span className="tabular-nums">{item.quantity} ×</span>
            <span className="min-w-0 break-words">{item.name}</span>
            {/* what gets forgotten stands out from the dish name */}
            {item.selectedModifiers && item.selectedModifiers.length > 0 && (
              <span className="col-start-2 text-[17px] leading-6 text-on-haldi-soft">
                {item.selectedModifiers.map((mod, i) => (
                  <span key={i} className={cn(/^no\b/i.test(mod.name) && "text-kokum") /* "No onion" is red; "Noodles" is not */}>{i > 0 && ", "}{mod.name}</span>
                ))}
              </span>
            )}
            {item.notes && <span className="col-start-2 mt-1 break-words rounded-xl bg-haldi-soft px-3 py-1.5 text-[17px] leading-6 text-on-haldi-soft">{item.notes}</span>}
          </li>
        ))}
      </ul>

      {showSendBackModal ? (
        <div className="space-y-2.5 rounded-2xl bg-surface-mid p-3">
          <label htmlFor={`back-${ticket.id}`} className="block text-base font-semibold">Why is it going back to {ticket.orderStatus === "DISPATCHED" ? "Ready" : ticket.orderStatus === "READY" ? "Cooking" : "New"}?</label>
          <input
            id={`back-${ticket.id}`}
            type="text"
            placeholder="Remake, rider delayed"
            value={sendBackReason}
            onChange={(e) => setSendBackReason(e.target.value)}
            className="h-14 w-full rounded-[14px] px-4 text-base placeholder:text-ink-2"
          />
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="lg" className="flex-1" onClick={() => setShowSendBackModal(false)}>Cancel</Button>
            <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={handleSendBackConfirm} disabled={!sendBackReason.trim()}>Send back</Button>
          </div>
        </div>
      ) : (
        ticket.orderStatus !== "COMPLETED" && ticket.orderStatus !== "CANCELLED" && (
          <div className="flex gap-2">
            {canSendBack && (
              <button
                type="button"
                onClick={() => setShowSendBackModal(true)}
                className="grid h-[72px] w-16 shrink-0 touch-manipulation place-items-center rounded-full text-ink-2 hover:bg-surface-mid"
                title="Send back"
                aria-label={`Send ticket ${token} back`}
              >
                <Undo2 className="h-6 w-6" />
              </button>
            )}
            {done && !mayHandOver ? (
              // A kitchen sign-in cannot close or send out an order (the API refuses it): say who does, instead of a button that always fails
              <p className="flex min-h-[72px] flex-1 items-center justify-center px-2 text-center text-[17px] font-semibold text-ink-2">
                {ticket.orderStatus === "DISPATCHED" ? "Out with the rider" : isDelivery ? "Waiting for the rider" : isTakeaway ? "Ready to hand over" : "Waiting to be served"}
              </p>
            ) : (
              <Button type="button" variant={done ? "secondary" : "default"} onClick={handleAction} className="min-h-[72px] min-w-0 flex-1 touch-manipulation whitespace-normal text-xl leading-6">
                {nextLabel}
              </Button>
            )}
          </div>
        )
      )}
    </article>
  )
}

export const KDSTicketCard = memo(KDSTicketCardBase)

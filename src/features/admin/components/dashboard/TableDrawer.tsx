import { useState } from "react"
import { createPortal } from "react-dom"
import { useModal } from "@/hooks/useModal"
import { toast } from "@/components/ui/toast"
import { TimeAgo } from "@/components/TimeAgo"
import { Armchair, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CloseButton } from "@/components/ui/close-button"
import { EmptyState } from "@/components/ui/empty"
import { KnownStatus, ORDER_STATUS, PAYMENT_STATUS, TABLE_STATUS } from "@/components/ui/status"
import { inr } from "@/lib/money"
import { nameOf } from "@/lib/tableName"
import { cn, isSameTableNumber } from "@/lib/utils"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { resolveOps } from "@/features/admin/settings/operations"
import { api } from "@/lib/api"
import type { Table, Order } from "@/types/domain"

interface TableDrawerProps {
  table: Table | null
  onClose: () => void
}

export function TableDrawer({ table, onClose }: TableDrawerProps) {
  const panelRef = useModal(Boolean(table), onClose)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const settleOrder = useAdminStore((s) => s.settleOrder)
  const role = useAuthStore((s) => s.user?.role)
  const activeOutlet = useAuthStore((s) => s.currentOutlet)
  // Stewards only settle bills when the outlet has turned that on (the API enforces the same rule)
  const canSettle = role !== "STEWARD" || resolveOps(activeOutlet?.operations).stewardCanSettle
  const updateTableStatus = useAdminStore((s) => s.updateTableStatus)

  const tableOrders: Order[] = table
    ? activeOrders.filter(
        (o) =>
          isSameTableNumber(o.tableNumber, table.tableNumber) &&
          o.orderStatus !== "COMPLETED" &&
          o.orderStatus !== "CANCELLED" // a cancelled order is closed: it is never billed or settled here
      )
    : []

  const totalUnbilled = tableOrders
    .filter((o) => o.paymentStatus === "PENDING")
    .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)

  const [settlingId, setSettlingId] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)

  // settleOrder works out the table's status itself (still cooking, waiting or free), so nothing is forced here
  const handleSettle = async (orderId: string) => {
    if (settlingId) return
    setSettlingId(orderId)
    try {
      await settleOrder(orderId, "PAID")
    } finally {
      setSettlingId(null)
    }
  }

  // Clearing a table never takes money: every bill must be settled first (it used to mark unpaid bills PAID without asking)
  const handleClearTable = async () => {
    if (!table || clearing) return
    if (tableOrders.some((o) => o.paymentStatus === "PENDING")) {
      toast.error("Settle the unpaid bills before clearing this table.")
      return
    }
    if (tableOrders.some((o) => o.orderStatus === "RECEIVED" || o.orderStatus === "PREPARING")
      && !window.confirm("Some dishes for this table are still in the kitchen. Clear the table and close those tickets anyway?")) return
    setClearing(true)
    try {
    for (const o of tableOrders) {
      try {
        await api.orders.updateStatus(o.id, "COMPLETED")
      } catch {
        // best effort: the order may already be closed; the table is vacated either way
      }
    }
    await updateTableStatus(table.id, "VACANT")
    onClose()
    } finally {
      setClearing(false)
    }
  }

  const isOpen = Boolean(table)

  // Drawn on <body> so the console's side rail never sits above it (tablets and desktops)
  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/60 transition-opacity duration-300",
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={onClose}
      />

      {/* Right-side panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={isOpen}
        aria-label={table ? `Table ${table.tableNumber}` : "Table details"}
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-full flex-col bg-surface-low text-ink shadow-[var(--float)] transition-transform duration-300 ease-out sm:w-[440px] sm:rounded-l-[28px]",
          isOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-5">
          <div>
            <h2 className="font-heading text-[28px] font-semibold leading-9">{table ? nameOf(table.tableNumber) : "–"}</h2>
            {table && <KnownStatus of={TABLE_STATUS} status={table.status} className="mt-1" />}
          </div>
          <CloseButton onClick={onClose} aria-label="Close table details" />
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-2">
          {tableOrders.length === 0 ? (
            <EmptyState icon={Armchair} title="No open orders">This table has nothing in the kitchen and no bill to pay.</EmptyState>
          ) : (
            tableOrders.map((order) => {
              const isPending = order.paymentStatus === "PENDING"
              return (
                <section key={order.id} className="border-b border-line pb-6 last:border-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KnownStatus of={ORDER_STATUS} status={order.orderStatus} />
                    <KnownStatus of={PAYMENT_STATUS} status={order.paymentStatus} label={isPending && order.paymentMethod === "PAY_AT_COUNTER" ? "Pays at the counter" : undefined} />
                    <span className="ml-auto text-sm leading-5 text-ink-2 tabular-nums">#{order.id.slice(-3).toUpperCase()}. <TimeAgo value={order.createdAt} /></span>
                  </div>
                  <ul className="mt-3 space-y-2 text-base leading-6">
                    {order.items.map((item, idx) => (
                      <li key={idx} className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 break-words"><span className="tabular-nums">{item.quantity} ×</span> {item.name}
                          {item.selectedModifiers.length > 0 && <span className="block text-sm leading-5 text-ink-2">{item.selectedModifiers.map((m) => m.name).join(", ")}</span>}
                        </span>
                        <span className="shrink-0 tabular-nums">{inr((Number(item.price || 0) + item.selectedModifiers.reduce((s, m) => s + Number(m.price || 0), 0)) * item.quantity)}</span>
                      </li>
                    ))}
                  </ul>
                  {/* Charges, so the lines add up to the total */}
                  <dl className="mt-2 space-y-1 text-[15px] leading-5 text-ink-2 tabular-nums">
                    {([["Service charge (optional)", order.serviceChargeAmount], ["Delivery", order.deliveryFee], ["GST", order.gstAmount]] as const).filter(([, v]) => Number(v || 0) > 0).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3"><dt>{k}</dt><dd>{inr(Number(v))}</dd></div>
                    ))}
                  </dl>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="font-heading text-[22px] font-semibold leading-7 tabular-nums">{inr(Number(order.totalAmount || 0))}</p>
                    {isPending && (canSettle
                      ? <Button variant="secondary" onClick={() => handleSettle(order.id)} disabled={settlingId === order.id}><Check className="h-[18px] w-[18px]" /> Mark paid</Button>
                      : <span className="text-[15px] text-ink-2">The cashier takes this payment</span>)}
                  </div>
                </section>
              )
            })
          )}
        </div>

        {tableOrders.length > 0 && (
          <div className="shrink-0 space-y-3 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            {totalUnbilled > 0 && <p className="flex items-baseline justify-between gap-3 rounded-[20px] bg-haldi-soft px-4 py-3 text-[15px] font-semibold text-on-haldi-soft"><span>Still to collect</span><span className="font-heading text-[22px] leading-7 tabular-nums">{inr(totalUnbilled)}</span></p>}
            <Button size="lg" className="w-full" onClick={handleClearTable} disabled={clearing} variant={totalUnbilled > 0 ? "secondary" : "default"} title={totalUnbilled > 0 ? "Settle the unpaid bills first" : undefined}>Free this table</Button>
          </div>
        )}
      </div>
    </>,
    document.body,
  )
}

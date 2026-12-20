// ─────────────────────────────────────────────────────────────────────────────
// TableDrawer – Slide-in right panel for a selected table's live order detail
// Shows items, payment status, and Settle / Clear actions.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react"
import { createPortal } from "react-dom"
import { useModal } from "@/hooks/useModal"
import { toast } from "@/components/ui/toast"
import { TimeAgo } from "@/components/TimeAgo"
import { X, CheckCircle2, Trash2, IndianRupee, Clock, Hash } from "lucide-react"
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
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300",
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
          "fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[420px] max-w-full flex flex-col bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl transition-transform duration-300 ease-out text-zinc-900 dark:text-zinc-100",
          isOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm border",
                table?.status === "OCCUPIED"
                  ? "bg-rose-500/20 border-rose-500/50 text-rose-600 dark:text-rose-300"
                  : table?.status === "PREPPING"
                  ? "bg-amber-500/20 border-amber-500/50 text-amber-600 dark:text-amber-300"
                  : table?.status === "SERVED"
                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-600 dark:text-emerald-300"
                  : "bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"
              )}
            >
              {table?.tableNumber ?? "–"}
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Table {table?.tableNumber} – Live View
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 capitalize">
                Status:{" "}
                <span className="font-semibold text-zinc-800 dark:text-zinc-300">
                  {table?.status?.toLowerCase() ?? "–"}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close table details"
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tableOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center mb-3">
                <Hash className="h-6 w-6 text-zinc-400 dark:text-zinc-600" />
              </div>
              <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">No active orders</p>
              <p className="text-xs text-zinc-400 dark:text-zinc-600 mt-1">
                This table has no open kitchen tickets.
              </p>
            </div>
          ) : (
            tableOrders.map((order) => {
              const isPending = order.paymentStatus === "PENDING"
              return (
                <div
                  key={order.id}
                  className="bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 overflow-hidden"
                >
                  {/* Order header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-700/60 bg-zinc-100/60 dark:bg-zinc-800/40">
                    <div className="flex items-center gap-2">
                      <Hash className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                      <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        Order #{order.id.slice(-3).toUpperCase()}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold border",
                          order.orderStatus === "READY"
                            ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            : order.orderStatus === "PREPARING"
                            ? "bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300"
                            : "bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300"
                        )}
                      >
                        {order.orderStatus}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400 dark:text-zinc-500">
                      <Clock className="h-3 w-3" />
                      <TimeAgo value={order.createdAt} />
                    </div>
                  </div>

                  {/* Items */}
                  <div className="px-4 py-3 space-y-2">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 flex-1 min-w-0">
                          <div className="mt-0.5 flex-shrink-0">
                            <IndianRupee className="h-3 w-3 text-zinc-400 dark:text-zinc-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 leading-snug">
                              {item.quantity}× {item.name}
                            </p>
                            {item.selectedModifiers.length > 0 && (
                              <p className="text-[11px] text-zinc-500 mt-0.5">
                                {item.selectedModifiers.map((m) => m.name).join(", ")}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 flex-shrink-0">
                          ₹
                          {(
                            (Number(item.price || 0) +
                              item.selectedModifiers.reduce((s, m) => s + Number(m.price || 0), 0)) *
                            item.quantity
                          ).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Charges, so the lines add up to the total */}
                  {(Number(order.serviceChargeAmount || 0) > 0 || Number(order.gstAmount || 0) > 0 || Number(order.deliveryFee || 0) > 0) && (
                    <div className="px-4 pb-2 space-y-0.5 text-xs text-zinc-500 tabular-nums">
                      {Number(order.serviceChargeAmount || 0) > 0 && <div className="flex justify-between"><span>Service charge (optional)</span><span>₹{Number(order.serviceChargeAmount).toFixed(2)}</span></div>}
                      {Number(order.deliveryFee || 0) > 0 && <div className="flex justify-between"><span>Delivery fee</span><span>₹{Number(order.deliveryFee).toFixed(2)}</span></div>}
                      {Number(order.gstAmount || 0) > 0 && <div className="flex justify-between"><span>GST</span><span>₹{Number(order.gstAmount).toFixed(2)}</span></div>}
                    </div>
                  )}

                  {/* Order footer */}
                  <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-200 dark:border-zinc-700/60 bg-zinc-100/40 dark:bg-zinc-900/40">
                    <div>
                      <p className="text-xs text-zinc-500">Total</p>
                      <p className="text-base font-black text-zinc-900 dark:text-zinc-100">
                        ₹{Number(order.totalAmount || 0).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isPending ? (
                        <>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                            {order.paymentMethod === "PAY_AT_COUNTER"
                              ? "Pay at Counter"
                              : "Unpaid"}
                          </span>
                          {canSettle ? (
                          <button
                            type="button"
                            onClick={() => handleSettle(order.id)}
                            disabled={settlingId === order.id}
                            className="flex min-h-10 items-center gap-1.5 px-3.5 rounded-lg disabled:opacity-60 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-lg shadow-emerald-900/40"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Settle
                          </button>
                          ) : (
                            <span className="text-[10px] text-zinc-500">Cashier settles</span>
                          )}
                        </>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Settled
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer Actions */}
        {tableOrders.length > 0 && (
          <div className="flex-shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-zinc-800 space-y-2.5 bg-zinc-50 dark:bg-zinc-950/50">
            {totalUnbilled > 0 && (
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-500/30">
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  Unbilled Balance
                </span>
                <span className="text-base font-black text-amber-700 dark:text-amber-400">
                  ₹{Number(totalUnbilled || 0).toFixed(2)}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleClearTable}
              disabled={clearing}
              title={totalUnbilled > 0 ? "Settle the unpaid bills first" : undefined}
              className="w-full flex items-center justify-center gap-2 h-11 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" />
              Clear Table & Mark Vacant
            </button>
          </div>
        )}
      </div>
    </>,
    document.body,
  )
}

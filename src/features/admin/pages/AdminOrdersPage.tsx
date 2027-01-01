import { WhoOrdered } from "../components/WhoOrdered"
import { canCloseAsServed } from "@/lib/orderStage"
import { inr } from "@/lib/money"
import { BillView } from "../components/BillView"
import { ServiceChargeToggle } from "../components/ServiceChargeToggle"
import { useOnChange } from "@/hooks/useOnChange"
import { useQuery } from "@/hooks/useQuery"
import { keyFor, releaseKey } from "@/lib/idempotency"
import { resolveOps } from "../settings/operations"
import { useState, useMemo } from "react"
import { toast } from "@/components/ui/toast"
import { TimeAgo } from "@/components/TimeAgo"
import { errMsg } from "@/lib/api"
import { PageHeader } from "@/components/console/PageHeader"
import { FilterChips, ViewTabs } from "@/components/ui/chips"
import { EmptyState } from "@/components/ui/empty"
import { Banner, KnownStatus, ORDER_STATUS, PAYMENT_STATUS } from "@/components/ui/status"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { api } from "@/lib/api"
import { Bike, Check, MapPin, MessageSquare, Printer, Receipt, ReceiptIndianRupee, Search, ShoppingBag, Star, Utensils, X } from "lucide-react"
import { cn } from "@/lib/utils"
import type { PaymentStatus, Order, OrderType } from "@/types/domain"

function formatDateTime(dateInput: Date | string | undefined): string {
  if (!dateInput) return "—"
  const date = new Date(dateInput)
  if (isNaN(date.getTime())) return "—"
  return date.toLocaleString("en-IN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata", // outlet time on every device (T-096)
  })
}


const METHOD: Record<string, string> = { UPI_INSTANT: "UPI", ONLINE: "Paid online", COD: "Cash on delivery", PAY_AT_COUNTER: "At the counter" }
const CANCEL_REASONS = ["Guest left", "Dish sold out", "Wrong table", "Ordered twice"]
const placeOf = (o: Order) => (o.orderType === "TAKEAWAY" ? "Takeaway" : o.orderType === "DELIVERY" ? "Delivery" : o.tableNumber || "No table")
const tokenOf = (o: Order | null) => o?.id.slice(-3).toUpperCase() ?? ""

const NO_ORDERS: Order[] = []
const PAST_PAGE = 100

export function AdminOrdersPage() {
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const settleOrder = useAdminStore((s) => s.settleOrder)
  const archiveOrder = useAdminStore((s) => s.archiveOrder)
  const cancelOrder = useAdminStore((s) => s.cancelOrder)
  const processRefund = useAdminStore((s) => s.processRefund)
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const staffRole = useAuthStore((s) => s.user?.role)
  // Owners and managers can refund part of a bill that was paid and served, e.g. for a cold dish (T-089)
  const canRefundPaid = staffRole === "SUPER_OWNER" || staffRole === "STORE_MANAGER"
  // Refunds are owner/manager only on the server, whatever the order's state
  const showRefund = (o: { paymentStatus?: string; orderStatus?: string }) =>
    canRefundPaid && (o.paymentStatus === "REFUND_PENDING" || o.paymentStatus === "PARTIALLY_REFUNDED" ||
    (o.paymentStatus === "PAID" && o.orderStatus === "COMPLETED"))
  // A cashier settles bills; moving, cancelling or archiving orders is for the floor team and managers (the API refuses cashiers)
  const canMoveOrders = staffRole !== "CASHIER"
  // Only an unpaid bill can be marked paid: the server refuses refunded and refund-pending ones
  const canMarkPaid = (o: { paymentStatus?: string }) => o.paymentStatus === "PENDING" || o.paymentStatus === "FAILED"
  const [payingId, setPayingId] = useState<string | null>(null)
  const markPaid = async (id: string) => {
    if (payingId) return
    setPayingId(id)
    try { await settleOrder(id, "PAID") } finally { setPayingId(null) }
  }
  const refreshActive = () => { void useAdminStore.getState().resyncOrders(outletSlug) }
  const clearFilters = () => {
    setSearch("")
    setStatusFilter("all")
    setTypeFilter("all")
    setStartDate("")
    setEndDate("")
  }
  const [submittingDialog, setSubmittingDialog] = useState(false)
  const outletSlug = currentOutlet?.slug || "pangat"

  // Sub-tab: "active" | "archived"
  const [activeTab, setActiveTab] = useState<"active" | "archived">("active")

  // Shared search & filters
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | "all">("all")
  const [typeFilter, setTypeFilter] = useState<OrderType | "all">("all")

  // Archived Tab Date filters
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")

  // Modals state
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<Order | null>(null)
  const [selectedFeedbackOrder, setSelectedFeedbackOrder] = useState<Order | null>(null)
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [refundOrder, setRefundOrder] = useState<Order | null>(null)
  const [refundAmount, setRefundAmount] = useState("")
  const [refundReason, setRefundReason] = useState("")
  const [refundMethod, setRefundMethod] = useState<'COUNTER_CASH' | 'GATEWAY_VERIFIED' | 'RAZORPAY'>('COUNTER_CASH')
  // The server refuses a refund above what is left on the bill; say so before the request
  const maxRefund = Math.max(0, Number(refundOrder?.totalAmount || 0) - Number(refundOrder?.refundAmount || 0))

  // The API returns past orders in pages of at most 100, newest first; "Show older orders" asks for one page more
  const [archivedPages, setArchivedPages] = useState(1)
  useOnChange(`${startDate}|${endDate}`, () => setArchivedPages(1))
  // Archived orders from the API, only while that tab is open. If the API cannot be reached, fall back to what this screen already knows.
  const archivedQuery = useQuery(
    async () => {
      try {
        const read = (page: number) => api.orders.list(outletSlug, {
          status: "ARCHIVED",
          page,
          limit: PAST_PAGE,
          // whole days in the outlet's time zone (IST): a bare date would be read as UTC midnight and cut 5½ hours off each end
          startDate: startDate ? `${startDate}T00:00:00+05:30` : undefined,
          endDate: endDate ? `${endDate}T23:59:59.999+05:30` : undefined,
        })
        const pages = await Promise.all(Array.from({ length: archivedPages }, (_, i) => read(i + 1)))
        return [...new Map(pages.flat().map((o) => [o.id, o])).values()] // an order closed between two reads can appear on both pages
      } catch (err) {
        console.warn("Failed to fetch archived orders from API:", err)
        return activeOrders.filter((o) => o.orderStatus === "COMPLETED")
      }
    },
    `${outletSlug}|${startDate}|${endDate}`,
    { enabled: activeTab === "archived" },
  )
  const archivedOrders: Order[] = archivedQuery.data ?? archivedQuery.lastData ?? NO_ORDERS
  const loadingArchived = archivedQuery.loading
  const fetchArchivedOrders = archivedQuery.reload

  // Active orders filtered: strictly exclude COMPLETED and CANCELLED
  const activeFiltered = useMemo(() => {
    return activeOrders.filter((order) => {
      if (order.orderStatus === "COMPLETED" || order.orderStatus === "CANCELLED") return false
      const matchSearch =
        order.id.toLowerCase().includes(search.toLowerCase()) ||
        (order.tableNumber ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (order.customerName ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (order.customerPhone ?? "").includes(search.replace(/\D/g, "") || "–") ||
        (order.customerEmail ?? "").toLowerCase().includes(search.toLowerCase()) ||
        order.items.some((i) => i.name.toLowerCase().includes(search.toLowerCase()))
      const matchStatus = statusFilter === "all" || order.paymentStatus === statusFilter
      const matchType = typeFilter === "all" || (order.orderType || "DINE_IN") === typeFilter
      return matchSearch && matchStatus && matchType
    })
  }, [activeOrders, search, statusFilter, typeFilter])

  // Archived orders filtered: include COMPLETED and CANCELLED
  const archivedFiltered = useMemo(() => {
    return archivedOrders.filter((order) => {
      if (order.orderStatus !== "COMPLETED" && order.orderStatus !== "CANCELLED") return false
      const matchSearch =
        order.id.toLowerCase().includes(search.toLowerCase()) ||
        (order.tableNumber ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (order.customerName ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (order.customerPhone ?? "").includes(search.replace(/\D/g, "") || "–") ||
        (order.customerEmail ?? "").toLowerCase().includes(search.toLowerCase()) ||
        order.items.some((i) => i.name.toLowerCase().includes(search.toLowerCase()))
      const matchStatus = statusFilter === "all" || order.paymentStatus === statusFilter
      const matchType = typeFilter === "all" || (order.orderType || "DINE_IN") === typeFilter
      return matchSearch && matchStatus && matchType
    })
  }, [archivedOrders, search, statusFilter, typeFilter])

  const currentDisplayList = activeTab === "active" ? activeFiltered : archivedFiltered

  const hasFilters = Boolean(search || statusFilter !== "all" || typeFilter !== "all" || startDate || endDate)
  const totalRevenue = currentDisplayList
    .filter((o) => o.paymentStatus === "PAID" || o.paymentStatus === "PARTIALLY_REFUNDED")
    .reduce((sum, o) => sum + Number(o.totalAmount || 0) - Number(o.refundAmount || 0), 0)

  const handlePrintReceipt = () => {
    window.print()
  }

  const openRefund = (order: Order) => {
    setRefundOrder(order)
    const remaining = order.paymentStatus === "PAID" ? 0 : Math.max(0, Number(order.totalAmount || 0) - Number(order.refundAmount || 0))
    setRefundAmount(remaining > 0 ? remaining.toString() : "")
    setRefundReason("")
    setRefundMethod(order.paymentMethod === "ONLINE" ? "RAZORPAY" : "COUNTER_CASH")
  }
  const sendOut = async (order: Order) => {
    try {
      await api.orders.updateStatus(order.id, "DISPATCHED")
      refreshActive()
    } catch (e) {
      toast.error(errMsg(e, "Could not send this order out. Please try again."))
    }
  }
  const delivered = async (order: Order) => {
    if (order.paymentStatus === "PENDING") {
      toast.error("The bill is still unpaid. Mark it paid before completing this delivery.")
      return
    }
    try {
      await api.orders.updateStatus(order.id, "COMPLETED")
      refreshActive()
    } catch (e) {
      toast.error(errMsg(e, "Could not mark this delivered. Please try again."))
    }
  }
  const isActive = activeTab === "active"
  const openCount = activeOrders.filter((o) => o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED").length
  // one solid button on the screen: the first order that is ready and still has to be paid
  const firstToPay = isActive ? currentDisplayList.find((o) => canMarkPaid(o) && (o.orderStatus === "READY" || o.orderStatus === "DISPATCHED"))?.id : undefined

  return (
    <div className="flex h-full flex-col overflow-auto bg-surface text-ink">
      <PageHeader
        title="Orders"
        sub={<span>{isActive ? "Paid, in the orders listed" : "Paid, in the past orders listed"}: <b className="font-semibold tabular-nums text-ink">{inr(totalRevenue)}</b></span>}
        actions={
          <ViewTabs
            label="Which orders"
            value={activeTab}
            onChange={setActiveTab}
            tabs={[{ value: "active", label: "Open", count: openCount }, { value: "archived", label: "Past orders" }]}
          />
        }
      />

      <div className="flex-1 space-y-4 p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
            <Input aria-label="Search orders" placeholder="Table, name, dish or order" className="rounded-full pl-12" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <FilterChips
            label="Filter by order type"
            className="min-w-0 max-sm:-mx-4 max-sm:px-4"
            value={typeFilter}
            onChange={setTypeFilter}
            chips={[{ value: "all", label: "All" }, { value: "DINE_IN", label: "Dine-in", icon: Utensils }, { value: "TAKEAWAY", label: "Takeaway", icon: ShoppingBag }, { value: "DELIVERY", label: "Delivery", icon: Bike }]}
          />
          <select aria-label="Filter by payment" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as PaymentStatus | "all")} className="h-11 rounded-[14px] px-4 text-[15px] font-semibold">
            <option value="all">All payments</option>
            {(["PAID", "PENDING", "FAILED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REFUNDED"] as const).map((v) => <option key={v} value={v}>{PAYMENT_STATUS[v].label}</option>)}
          </select>
          {!isActive && (
            <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink-2">
              <label className="flex items-center gap-2">From <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-11 rounded-[14px] px-3 text-[15px] text-ink" /></label>
              <label className="flex items-center gap-2">to <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-11 rounded-[14px] px-3 text-[15px] text-ink" /></label>
            </div>
          )}
          {hasFilters && <Button variant="ghost" onClick={clearFilters} className="px-3"><X className="h-[18px] w-[18px]" /> Clear</Button>}
        </div>

        {currentDisplayList.length === 0 ? (
          <EmptyState
            icon={ReceiptIndianRupee}
            title={!isActive && loadingArchived ? "Loading past orders…" : hasFilters ? "Nothing matches" : isActive ? "No open orders" : "No past orders yet"}
            action={hasFilters && <Button variant="secondary" onClick={clearFilters}>Show all orders</Button>}
          >
            {isActive
              ? hasFilters ? "No open order matches your search or filters." : "New orders appear here as soon as guests place them."
              : loadingArchived ? null : hasFilters ? "No past order matches your search, filters or dates." : "Orders move here once they are served, delivered or cancelled."}
          </EmptyState>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-3">
            {currentDisplayList.map((order) => (
              <article key={order.id} data-order-id={order.id} className="flex flex-col gap-3 rounded-3xl bg-surface-low p-5">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="min-w-0 break-words font-heading text-[22px] font-semibold leading-7">{placeOf(order)}</h2>
                    <p className="shrink-0 font-heading text-[22px] font-semibold leading-7 tabular-nums">{inr(order.totalAmount)}</p>
                  </div>
                  <p className="flex flex-wrap gap-x-2 text-sm leading-5 text-ink-2">
                    <span className="tabular-nums">#{tokenOf(order)}</span>
                    {isActive ? <span title={formatDateTime(order.createdAt)}><TimeAgo value={order.createdAt} /></span> : <span>{formatDateTime(order.settledAt || order.createdAt)}</span>}
                    {order.orderType !== "DINE_IN" && order.customerName && <span className="min-w-0 break-words">{order.customerName}</span>}
                    <span>{METHOD[order.paymentMethod || "UPI_INSTANT"] ?? "At the counter"}</span>
                  </p>
                </div>

                {order.orderType === "DELIVERY" && order.deliveryAddress && (
                  <p className="flex items-start gap-2 text-[15px] leading-[22px] text-ink-2"><MapPin className="mt-0.5 h-[18px] w-[18px] shrink-0" /><span className="min-w-0 break-words">{order.deliveryAddress}</span></p>
                )}

                <ul className="space-y-1 text-[15px] leading-[22px]">
                  {order.items.map((item, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words"><span className="tabular-nums">{item.quantity} ×</span> {item.name}</span>
                      <span className="shrink-0 tabular-nums text-ink-2">{inr((Number(item.price || 0) + (item.selectedModifiers ?? []).reduce((sum, m) => sum + Number(m.price || 0), 0)) * item.quantity)}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap gap-1.5">
                  <KnownStatus of={ORDER_STATUS} status={order.orderStatus} />
                  <KnownStatus of={PAYMENT_STATUS} status={order.paymentStatus} />
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  {isActive && canMarkPaid(order) && (
                    <Button variant={order.id === firstToPay ? "default" : "secondary"} onClick={() => markPaid(order.id)} disabled={payingId === order.id}><Check className="h-[18px] w-[18px]" /> Mark paid</Button>
                  )}
                  {canMoveOrders && isActive && order.orderType === "DELIVERY" && order.orderStatus === "READY" && (
                    <Button variant="secondary" onClick={() => void sendOut(order)}><Bike className="h-[18px] w-[18px]" /> Send out</Button>
                  )}
                  {canMoveOrders && isActive && order.orderType === "DELIVERY" && order.orderStatus === "DISPATCHED" && (
                    <Button variant="secondary" onClick={() => void delivered(order)}>Delivered</Button>
                  )}
                  {canMoveOrders && isActive && canCloseAsServed(order) && (
                    <Button variant="secondary" title="Close this order as served" onClick={async () => { await archiveOrder(order.id); fetchArchivedOrders() }}>Served</Button>
                  )}
                  {showRefund(order) && <Button variant="secondary" onClick={() => openRefund(order)}>Refund</Button>}
                  {isActive && <ServiceChargeToggle order={order} outletRate={currentOutlet?.serviceChargePercentage} role={staffRole} />}
                  <Button variant="ghost" className="px-3" onClick={() => setSelectedReceiptOrder(order)}><Receipt className="h-[18px] w-[18px]" /> Bill</Button>
                  {order.feedback && (
                    <Button variant="ghost" className="px-3" onClick={() => setSelectedFeedbackOrder(order)} aria-label={`Guest rating: ${order.feedback.rating} out of 5`}><Star className="h-[18px] w-[18px] fill-current" /> {order.feedback.rating}</Button>
                  )}
                  {canMoveOrders && isActive && order.orderStatus !== "COMPLETED" && (
                    <Button variant="ghost" className="ml-auto px-3 text-kokum" onClick={() => { setCancellingOrder(order); setCancelReason("") }}>Cancel</Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {activeTab === "archived" && archivedOrders.length >= archivedPages * PAST_PAGE && (
        <div className="px-4 pb-6 text-center text-[15px] text-ink-2 sm:px-6">
          <p>Showing the latest {archivedOrders.length} past orders. Search and the total above cover only these.</p>
          <Button variant="secondary" disabled={loadingArchived} onClick={() => { setArchivedPages((n) => n + 1); fetchArchivedOrders() }} className="mt-2">{loadingArchived ? "Loading…" : "Show older orders"}</Button>
        </div>
      )}

      {/* ── Expandable Itemized Receipt Drawer / Dialog ──────────────────────── */}
      <Dialog
        open={Boolean(selectedReceiptOrder)}
        onOpenChange={(open) => !open && setSelectedReceiptOrder(null)}
      >
        <DialogContent className="overflow-hidden p-0 sm:max-w-md">
          {selectedReceiptOrder && (
            <div className="flex flex-col max-h-[85dvh]">
              <div className="flex-1 overflow-y-auto">
                <WhoOrdered order={selectedReceiptOrder} />
                <BillView orderId={selectedReceiptOrder.id} footer={resolveOps(currentOutlet?.operations).receiptFooter || undefined} showSetupHints />
              </div>

              {/* Receipt Footer Controls */}
              <div className="flex items-center justify-end gap-2 p-4">
                <Button variant="ghost" onClick={() => setSelectedReceiptOrder(null)}>Close</Button>
                <Button onClick={handlePrintReceipt}><Printer className="h-[18px] w-[18px]" /> Print bill</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── What the guest said ─────────────────────────────────────────────── */}
      <Dialog open={Boolean(selectedFeedbackOrder)} onOpenChange={(open) => !open && setSelectedFeedbackOrder(null)}>
        <DialogContent className="sm:max-w-md">
          {selectedFeedbackOrder?.feedback && (
            <>
              <DialogHeader>
                <DialogTitle>What the guest said</DialogTitle>
                <DialogDescription>{placeOf(selectedFeedbackOrder)}, order #{tokenOf(selectedFeedbackOrder)}. {formatDateTime(selectedFeedbackOrder.feedback.submittedAt)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <p className="flex items-center gap-3">
                  <span className="font-heading text-[32px] font-semibold leading-9">{selectedFeedbackOrder.feedback.rating} of 5</span>
                  <span className="flex gap-0.5" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn("h-6 w-6", n <= selectedFeedbackOrder.feedback!.rating ? "fill-haldi text-haldi" : "text-line")} />)}</span>
                </p>
                {(selectedFeedbackOrder.feedback.tags?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5">{selectedFeedbackOrder.feedback.tags!.map((tag, i) => <span key={i} className="rounded-full bg-surface-high px-3 py-1 text-sm font-semibold leading-5">{tag}</span>)}</div>
                )}
                <p className="flex items-start gap-2.5 text-base leading-6"><MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-ink-2" />{selectedFeedbackOrder.feedback.comment ? `“${selectedFeedbackOrder.feedback.comment}”` : <span className="text-ink-2">They left no comment.</span>}</p>
              </div>
              <DialogFooter><Button variant="secondary" onClick={() => setSelectedFeedbackOrder(null)}>Close</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Cancel an order ─────────────────────────────────────────────────── */}
      <Dialog open={Boolean(cancellingOrder)} onOpenChange={(open) => !open && setCancellingOrder(null)}>
        <DialogContent className="sm:max-w-md">
          {cancellingOrder && (
            <>
              <DialogHeader>
                <DialogTitle>{cancellingOrder.paymentStatus === "PAID" ? "Cancel a paid order?" : `Cancel order #${tokenOf(cancellingOrder)}?`}</DialogTitle>
                <DialogDescription>{placeOf(cancellingOrder)}{cancellingOrder.customerName ? `, ${cancellingOrder.customerName}` : ""}. Your reason is kept in the activity log.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                {cancellingOrder.paymentStatus === "PAID" && <Banner tone="care" title={`${inr(cancellingOrder.totalAmount)} was already paid`}>A refund will be set up. You then return the money.</Banner>}
                <div role="group" aria-label="Common reasons" className="flex flex-wrap gap-2">
                  {CANCEL_REASONS.map((r) => (
                    <button key={r} type="button" aria-pressed={cancelReason === r} onClick={() => setCancelReason(r)} className={cn("min-h-11 px-4 text-[15px] font-semibold", cancelReason === r ? "rounded-full bg-mist text-on-mist" : "edge rounded-[14px] hover:bg-surface-mid")}>{r}</button>
                  ))}
                </div>
                <div>
                  <label htmlFor="cancel-reason" className="mb-1.5 block text-[15px] font-semibold">Reason</label>
                  <Input id="cancel-reason" placeholder="Pick one above or write your own" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  className="text-kokum"
                  disabled={!cancelReason.trim() || submittingDialog}
                  onClick={async () => {
                    if (cancelReason.trim() && !submittingDialog) {
                      setSubmittingDialog(true)
                      try {
                        await cancelOrder(cancellingOrder.id, cancelReason.trim())
                        setCancellingOrder(null)
                      } catch (e) {
                        toast.error(errMsg(e, "Could not cancel the order. Please try again."))
                      } finally {
                        setSubmittingDialog(false)
                      }
                    }
                  }}
                >
                  Cancel order
                </Button>
                <Button onClick={() => setCancellingOrder(null)}>Keep the order</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Give a refund ───────────────────────────────────────────────────── */}
      <Dialog open={Boolean(refundOrder)} onOpenChange={(open) => !open && setRefundOrder(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Give a refund</DialogTitle>
            <DialogDescription>Order #{tokenOf(refundOrder)}. Paid {inr(refundOrder?.totalAmount || 0)}{Number(refundOrder?.refundAmount || 0) > 0 ? `, ${inr(refundOrder?.refundAmount || 0)} already returned` : ""}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label htmlFor="refund-amount" className="mb-1.5 block text-[15px] font-semibold">Amount (₹)</label>
              <Input id="refund-amount" type="number" inputMode="decimal" max={maxRefund} step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} aria-invalid={Number(refundAmount) > maxRefund + 0.001} aria-describedby="refund-help" />
              <p id="refund-help" className={cn("mt-1.5 text-sm leading-5", Number(refundAmount) > maxRefund + 0.001 ? "font-semibold text-kokum" : "text-ink-2")}>You can refund up to {inr(maxRefund)}.</p>
            </div>
            <div>
              <label htmlFor="refund-method" className="mb-1.5 block text-[15px] font-semibold">How the guest gets it back</label>
              <select id="refund-method" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as 'COUNTER_CASH' | 'GATEWAY_VERIFIED' | 'RAZORPAY')} className="h-12 w-full rounded-[14px] px-4 text-base">
                {refundOrder?.paymentMethod === "ONLINE" && <option value="RAZORPAY">Refund to the guest through Razorpay (to the card or UPI they paid with)</option>}
                <option value="COUNTER_CASH">Cash returned at the counter</option>
                <option value="GATEWAY_VERIFIED">Returned by UPI or bank transfer (you send it yourself)</option>
              </select>
              <p className="mt-1.5 text-sm leading-5 text-ink-2">{refundMethod === "RAZORPAY" ? "Pangat sends the money back through your Razorpay account and issues the credit note. Razorpay normally returns it to the guest within 5 to 7 working days." : "Pangat records the refund and issues the credit note. It does not send money: return it to the guest yourself."}</p>
            </div>
            <div>
              <label htmlFor="refund-reason" className="mb-1.5 block text-[15px] font-semibold">Reason</label>
              <Input id="refund-reason" placeholder="Cold dish, charged twice" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRefundOrder(null)}>Back</Button>
            <Button
              disabled={!refundAmount || Number(refundAmount) <= 0 || Number(refundAmount) > maxRefund + 0.001 || !refundReason.trim() || submittingDialog}
              onClick={async () => {
                if (refundOrder && refundAmount && refundReason.trim() && !submittingDialog) {
                  setSubmittingDialog(true)
                  try {
                    const refundScope = `refund:${refundOrder.id}`
                    const refundBody = { refundMethod, amount: Number(refundAmount), reason: refundReason.trim() }
                    // same refund retried (double-click, timeout) reuses the key; the server returns the original credit note
                    await processRefund(refundOrder.id, { ...refundBody, idempotencyKey: keyFor(refundScope, refundBody) })
                    releaseKey(refundScope)
                    setRefundOrder(null)
                    toast.success(`Refund of ₹${Number(refundAmount).toFixed(2)} recorded`)
                    // the past orders are their own list: without this the order still reads "paid" and invites a second refund
                    fetchArchivedOrders()
                  } catch (e) {
                    toast.error(errMsg(e, "Could not record the refund. Please try again."))
                  } finally {
                    setSubmittingDialog(false)
                  }
                }
              }}
            >
              Give refund
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

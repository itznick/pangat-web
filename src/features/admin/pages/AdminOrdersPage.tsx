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
import { ScrollRow } from "@/components/ui/ScrollRow"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { api } from "@/lib/api"
import {
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  Check,
  Archive,
  Receipt,
  Calendar,
  Printer,
  RotateCcw,
  Star,
  MessageSquare,
  ShoppingBag,
  Bike,
  Utensils,
} from "lucide-react"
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


const PAYMENT_CONFIG: Record<
  PaymentStatus,
  { label: string; color: string; bg: string; icon: typeof CheckCircle2 }
> = {
  PAID: {
    label: "Settled / Paid",
    color: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-500/10 border-emerald-500/25",
    icon: CheckCircle2,
  },
  PENDING: {
    label: "Payment Pending",
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-500/10 border-amber-500/25",
    icon: Clock,
  },
  FAILED: {
    label: "Failed",
    color: "text-rose-700 dark:text-rose-400",
    bg: "bg-rose-500/10 border-rose-500/25",
    icon: XCircle,
  },
  REFUND_PENDING: {
    label: "Refund Pending",
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-500/10 border-amber-500/25",
    icon: Clock,
  },
  PARTIALLY_REFUNDED: {
    label: "Partially Refunded",
    color: "text-purple-700 dark:text-purple-400",
    bg: "bg-purple-500/10 border-purple-500/25",
    icon: CheckCircle2,
  },
  REFUNDED: {
    label: "Refunded",
    color: "text-zinc-600 dark:text-zinc-400",
    bg: "bg-zinc-100 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700",
    icon: CheckCircle2,
  },
}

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

  return (
    <div className="flex flex-col h-full overflow-auto bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* ── Page Header ───────────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink className="text-zinc-500 dark:text-zinc-400">Admin</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="text-zinc-900 dark:text-zinc-100 font-medium">
                  Orders & Settlements
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">Orders & Settlements</h1>
        </div>

        <div className="text-right">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {activeTab === "active" ? "Paid, in the orders listed" : "Paid, in the past orders listed"}
          </p>
          <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {inr(totalRevenue)}
          </p>
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-6 space-y-5">
        {/* ── Sub-Tab Navigation Header ────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200/80 dark:border-zinc-800/80 pb-4">
          <div className="flex items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("active")}
              className={cn(
                "min-h-10 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-2",
                activeTab === "active"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              )}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Active ({activeOrders.filter((o) => o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED").length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("archived")}
              className={cn(
                "min-h-10 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-2",
                activeTab === "archived"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              )}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Past orders</span>
            </button>
          </div>

          {/* Archived Date Filters */}
          {activeTab === "archived" && (
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 rounded-xl shadow-xs">
                <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-zinc-500 text-[11px]">From:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent border-0 text-zinc-900 dark:text-zinc-200 text-xs focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 rounded-xl shadow-xs">
                <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-zinc-500 text-[11px]">To:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent border-0 text-zinc-900 dark:text-zinc-200 text-xs focus:outline-none"
                />
              </div>

              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setStartDate("")
                    setEndDate("")
                  }}
                  className="flex h-10 w-10 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                  title="Clear Dates"
                  aria-label="Clear dates"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Search & Status Filters ──────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <Input
              aria-label="Search orders"
              placeholder="Search order ID, table number, item..."
              className="pl-9 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 text-xs h-9 rounded-xl shadow-xs w-full"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {/* Order Type Filter */}
            <ScrollRow aria-label="Filter by order type" className="-mx-4 flex items-center gap-2 px-4 sm:mx-0 sm:flex-wrap sm:px-0 sm:overflow-visible">
            {(["all", "DINE_IN", "TAKEAWAY", "DELIVERY"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={typeFilter === t}
                onClick={() => setTypeFilter(t)}
                className={cn(
                  "shrink-0 whitespace-nowrap px-3 py-1.5 sm:py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 min-h-10",
                  typeFilter === t
                    ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                    : "bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-zinc-900 dark:hover:text-zinc-200"
                )}
              >
                {t === "all" ? (
                  "All Types"
                ) : t === "DINE_IN" ? (
                  <><Utensils className="h-3 w-3" /> Dine-In</>
                ) : t === "TAKEAWAY" ? (
                  <><ShoppingBag className="h-3 w-3" /> Takeaway</>
                ) : (
                  <><Bike className="h-3 w-3" /> Delivery</>
                )}
              </button>
            ))}
            </ScrollRow>

            <div className="hidden sm:block w-[1px] h-5 bg-zinc-200 dark:bg-zinc-800 mx-1" />

            {/* Payment Filter */}
            <ScrollRow aria-label="Filter by payment status" className="-mx-4 flex items-center gap-2 px-4 sm:mx-0 sm:flex-wrap sm:px-0 sm:overflow-visible">
            {(["all", "PAID", "PENDING", "FAILED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REFUNDED"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={statusFilter === s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "shrink-0 whitespace-nowrap px-3 py-1.5 sm:py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer min-h-10",
                  statusFilter === s
                    ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                    : "bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-zinc-900 dark:hover:text-zinc-200"
                )}
              >
                {s === "all" ? "All Payments" : PAYMENT_CONFIG[s]?.label ?? s}
              </button>
            ))}
            </ScrollRow>
          </div>
        </div>

        {/* ── Orders Table / Mobile Cards ─────────────────────────────────────── */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden shadow-xs">
          <Table className="hidden 2xl:table">
            <TableHeader>
              <TableRow className="border-b border-zinc-200/80 dark:border-zinc-800/80 hover:bg-transparent">
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Order ID</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Placed Date & Time</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Fulfillment / Table</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Items</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Payment Method</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Status</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Settled At</TableHead>
                <TableHead className="text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Total (₹)</TableHead>
                <TableHead className="text-right text-zinc-500 dark:text-zinc-400 font-semibold text-xs">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {currentDisplayList.map((order) => {
                const payment = PAYMENT_CONFIG[order.paymentStatus] || PAYMENT_CONFIG.PENDING
                const PayIcon = payment.icon

                const paymentMethod = order.paymentMethod || "UPI_INSTANT"
                const settlementTime = order.settledAt
                  ? formatDateTime(order.settledAt)
                  : order.paymentStatus === "PAID"
                  ? formatDateTime(order.createdAt)
                  : "—"

                return (
                  <TableRow
                    key={order.id}
                    className="border-b border-zinc-200/70 dark:border-zinc-800/60 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 transition-colors"
                  >
                    <TableCell>
                      <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700/60 px-2 py-0.5 rounded font-semibold">
                        #{order.id.slice(-6)}
                      </span>
                    </TableCell>

                    <TableCell>
                      <div>
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                          {formatDateTime(order.createdAt)}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          <TimeAgo value={order.createdAt} />
                        </p>
                      </div>
                    </TableCell>

                    <TableCell>
                      {order.orderType === "TAKEAWAY" ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/25 text-xs inline-flex items-center gap-1.5">
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>{order.customerName || "Takeaway"}</span>
                        </span>
                      ) : order.orderType === "DELIVERY" ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-purple-700 dark:text-purple-300 bg-purple-500/10 px-2.5 py-1 rounded-lg border border-purple-500/25 text-xs inline-flex items-center gap-1.5 w-fit">
                            <Bike className="h-3.5 w-3.5" />
                            <span>{order.customerName || "Delivery"}</span>
                          </span>
                          {order.deliveryAddress && (
                            <span className="text-[10px] text-zinc-500 truncate max-w-[150px]">
                              {order.deliveryAddress}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs inline-flex items-center gap-1.5">
                          <Utensils className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Table {order.tableNumber || "—"}</span>
                        </span>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-col gap-0.5 max-w-[200px]">
                        {order.items.map((item, i) => (
                          <span key={i} className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                            <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{item.quantity}×</strong>{" "}
                            {item.name}
                          </span>
                        ))}
                      </div>
                    </TableCell>

                    <TableCell>
                      <span
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1",
                          paymentMethod === "UPI_INSTANT"
                            ? "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25"
                            : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25"
                        )}
                      >
                        {paymentMethod === "UPI_INSTANT" ? "⚡ UPI Instant" : paymentMethod === "ONLINE" ? "💳 Paid online" : paymentMethod === "COD" ? "🛵 Cash on Delivery (COD)" : "🏢 Pay at Counter"}
                      </span>
                    </TableCell>

                    <TableCell>
                      <div
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold",
                          payment.bg,
                          payment.color
                        )}
                      >
                        <PayIcon className="h-3 w-3" />
                        <span>{payment.label}</span>
                      </div>
                    </TableCell>

                    <TableCell>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                        {settlementTime}
                      </span>
                    </TableCell>

                    <TableCell>
                      <span className="font-bold text-zinc-900 dark:text-zinc-50 text-sm tabular-nums">
                        {inr(order.totalAmount)}
                      </span>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {activeTab === "active" && (
                          <ServiceChargeToggle order={order} outletRate={currentOutlet?.serviceChargePercentage} role={staffRole} />
                        )}
                        {canMarkPaid(order) && activeTab === "active" && (
                          <button
                            type="button"
                            onClick={() => markPaid(order.id)}
                            disabled={payingId === order.id}
                            className="inline-flex min-h-9 items-center gap-1 px-2.5 py-1 rounded-lg disabled:opacity-60 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                          >
                            <Check className="h-3 w-3" />
                            <span>Mark Paid</span>
                          </button>
                        )}

                        {canMoveOrders && activeTab === "active" && order.orderType === "DELIVERY" && order.orderStatus === "READY" && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.orders.updateStatus(order.id, "DISPATCHED")
                                refreshActive()
                              } catch (e) {
                                toast.error(errMsg(e, "Failed to dispatch order"))
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 hover:bg-purple-600 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                            title="Dispatch delivery order"
                          >
                            <Bike className="h-3 w-3" />
                            <span>Dispatch</span>
                          </button>
                        )}

                        {canMoveOrders && activeTab === "active" && order.orderType === "DELIVERY" && order.orderStatus === "DISPATCHED" && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (order.paymentStatus === "PENDING") {
                                toast.error("The bill is still unpaid. Mark it paid before completing this delivery.")
                                return
                              }
                              try {
                                await api.orders.updateStatus(order.id, "COMPLETED")
                                refreshActive()
                              } catch (e) {
                                toast.error(errMsg(e, "Failed to mark delivered"))
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                            title="Mark delivery completed"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Delivered</span>
                          </button>
                        )}

                        {canMoveOrders && activeTab === "active" && order.orderStatus !== "COMPLETED" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingOrder(order)
                              setCancelReason("")
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/20 text-xs font-semibold transition-colors cursor-pointer"
                            title="Cancel Order"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Cancel</span>
                          </button>
                        )}

                        {showRefund(order) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundOrder(order)
                              const remaining = order.paymentStatus === "PAID" ? 0 : Math.max(0, Number(order.totalAmount || 0) - Number(order.refundAmount || 0))
                              setRefundAmount(remaining > 0 ? remaining.toString() : "")
                              setRefundReason("")
                              setRefundMethod(order.paymentMethod === "ONLINE" ? "RAZORPAY" : "COUNTER_CASH")
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/15 hover:bg-purple-600/25 text-purple-700 dark:text-purple-300 border border-purple-500/30 text-xs font-semibold transition-colors cursor-pointer"
                            title="Process Refund"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Refund</span>
                          </button>
                        )}

                        {canMoveOrders && activeTab === "active" && canCloseAsServed(order) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await archiveOrder(order.id)
                              fetchArchivedOrders()
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white border border-zinc-200 dark:border-zinc-700 text-xs font-semibold transition-colors cursor-pointer"
                            title="Close this order as served"
                          >
                            <Check className="h-3 w-3" />
                            <span>Served</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedFeedbackOrder(order)}
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                            order.feedback
                              ? "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                              : "bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border-zinc-200 dark:border-zinc-700"
                          )}
                          title="View Customer Feedback & Rating"
                        >
                          <Star
                            className={cn(
                              "h-3 w-3",
                              order.feedback ? "text-amber-500 fill-amber-500" : "text-zinc-400"
                            )}
                          />
                          <span>{order.feedback ? `${order.feedback.rating}★` : "Feedback"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedReceiptOrder(order)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white border border-zinc-200 dark:border-zinc-700 text-xs font-semibold transition-colors cursor-pointer"
                          title="View Itemized Receipt Drawer"
                        >
                          <Receipt className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Receipt</span>
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}

              {currentDisplayList.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="h-48 text-center">
                    <div className="flex flex-col items-center justify-center text-zinc-500">
                      <Clock className="h-8 w-8 mb-2 text-zinc-500" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                        {loadingArchived
                          ? "Loading past orders…"
                          : "No orders found in this view"}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                        {activeTab === "active"
                          ? hasFilters ? "No open order matches your search or filters." : "New orders appear here as soon as guests place them."
                    : hasFilters ? "No past order matches your search, filters or dates." : "Orders move here once they are served, delivered or cancelled."}
                      </p>
                      {(search || statusFilter !== "all" || typeFilter !== "all" || startDate || endDate) && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className="mt-3 min-h-10 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 dark:hover:text-emerald-300 cursor-pointer"
                        >
                          Clear All Filters
                        </button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {/* Mobile Orders Cards */}
          <div className="block 2xl:hidden divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
            {currentDisplayList.map((order) => {
              const payment = PAYMENT_CONFIG[order.paymentStatus] || PAYMENT_CONFIG.PENDING
              const PayIcon = payment.icon
              const paymentMethod = order.paymentMethod || "UPI_INSTANT"

              return (
                <div key={order.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700/60 px-2 py-0.5 rounded font-bold">
                          #{order.id.slice(-6)}
                        </span>
                        {order.orderType === "TAKEAWAY" ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/25 text-[11px] inline-flex items-center gap-1">
                            <ShoppingBag className="h-3 w-3" />
                            <span>{order.customerName || "Takeaway"}</span>
                          </span>
                        ) : order.orderType === "DELIVERY" ? (
                          <span className="font-semibold text-purple-700 dark:text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded-lg border border-purple-500/25 text-[11px] inline-flex items-center gap-1">
                            <Bike className="h-3 w-3" />
                            <span>{order.customerName || "Delivery"}</span>
                          </span>
                        ) : (
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] inline-flex items-center gap-1">
                            <Utensils className="h-3 w-3 text-zinc-400" />
                            <span>Table {order.tableNumber || "—"}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        {formatDateTime(order.createdAt)} • <TimeAgo value={order.createdAt} />
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="font-bold text-zinc-900 dark:text-white text-base tabular-nums">
                        {inr(order.totalAmount)}
                      </div>
                      <div
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold mt-0.5",
                          payment.bg,
                          payment.color
                        )}
                      >
                        <PayIcon className="h-2.5 w-2.5" />
                        <span>{payment.label}</span>
                      </div>
                    </div>
                  </div>

                  {/* Delivery address if available */}
                  {order.orderType === "DELIVERY" && order.deliveryAddress && (
                    <p className="text-[11px] text-zinc-500 bg-zinc-50 dark:bg-zinc-950 p-2 rounded-lg border border-zinc-200/60 dark:border-zinc-800/60">
                      📍 {order.deliveryAddress}
                    </p>
                  )}

                  {/* Items summary */}
                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/60 dark:border-zinc-800/60 text-xs space-y-1">
                    {order.items.map((item, i) => (
                      <div key={i} className="flex items-center justify-between text-zinc-700 dark:text-zinc-300">
                        <div className="min-w-0 truncate mr-2">
                          <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{item.quantity}×</strong>{" "}
                          <span>{item.name}</span>
                        </div>
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 tabular-nums text-[11px]">
                          ₹{((Number(item.price || 0) + (item.selectedModifiers ?? []).reduce((sum, m) => sum + Number(m.price || 0), 0)) * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                    <div className="pt-1.5 mt-1 border-t border-zinc-200/50 dark:border-zinc-800/50 flex items-center justify-between text-[11px] text-zinc-500">
                      <span>Method:</span>
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        {paymentMethod === "UPI_INSTANT" ? "⚡ UPI Instant" : paymentMethod === "ONLINE" ? "💳 Online" : paymentMethod === "COD" ? "🛵 COD" : "🏢 Counter"}
                      </span>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    {activeTab === "active" && (
                      <ServiceChargeToggle order={order} outletRate={currentOutlet?.serviceChargePercentage} role={staffRole} className="min-h-10" />
                    )}
                    {canMarkPaid(order) && activeTab === "active" && (
                      <button
                        type="button"
                        onClick={() => markPaid(order.id)}
                        disabled={payingId === order.id}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold min-h-10 disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Mark Paid</span>
                      </button>
                    )}

                    {canMoveOrders && activeTab === "active" && order.orderType === "DELIVERY" && order.orderStatus === "READY" && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.orders.updateStatus(order.id, "DISPATCHED")
                            refreshActive()
                          } catch (e) {
                            toast.error(errMsg(e, "Failed to dispatch order"))
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-xs font-semibold min-h-10"
                      >
                        <Bike className="h-3.5 w-3.5" />
                        <span>Dispatch</span>
                      </button>
                    )}

                    {canMoveOrders && activeTab === "active" && order.orderType === "DELIVERY" && order.orderStatus === "DISPATCHED" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (order.paymentStatus === "PENDING") {
                            toast.error("The bill is still unpaid. Mark it paid before completing this delivery.")
                            return
                          }
                          try {
                            await api.orders.updateStatus(order.id, "COMPLETED")
                            refreshActive()
                          } catch (e) {
                            toast.error(errMsg(e, "Failed to mark delivered"))
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold min-h-10"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Delivered</span>
                      </button>
                    )}

                    {canMoveOrders && activeTab === "active" && order.orderStatus !== "COMPLETED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingOrder(order)
                          setCancelReason("")
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 text-xs font-semibold min-h-10"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}

                    {showRefund(order) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundOrder(order)
                          const remaining = order.paymentStatus === "PAID" ? 0 : Math.max(0, Number(order.totalAmount || 0) - Number(order.refundAmount || 0))
                          setRefundAmount(remaining > 0 ? remaining.toString() : "")
                          setRefundReason("")
                          setRefundMethod(order.paymentMethod === "ONLINE" ? "RAZORPAY" : "COUNTER_CASH")
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-600/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 text-xs font-semibold min-h-10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Refund</span>
                      </button>
                    )}

                    {canMoveOrders && activeTab === "active" && canCloseAsServed(order) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await archiveOrder(order.id)
                          fetchArchivedOrders()
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold min-h-10"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Served</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedFeedbackOrder(order)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold min-h-10",
                        order.feedback
                          ? "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700"
                      )}
                    >
                      <Star className={cn("h-3.5 w-3.5", order.feedback ? "text-amber-500 fill-amber-500" : "text-zinc-400")} />
                      <span>{order.feedback ? `${order.feedback.rating}★` : "Feedback"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedReceiptOrder(order)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold min-h-10"
                    >
                      <Receipt className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Receipt</span>
                    </button>
                  </div>
                </div>
              )
            })}

            {currentDisplayList.length === 0 && (
              <div className="py-12 px-4 text-center text-zinc-500 space-y-2">
                <Clock className="h-8 w-8 mx-auto text-zinc-500" />
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                  {loadingArchived ? "Loading past orders…" : "No orders found in this view"}
                </p>
                <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                  {activeTab === "active"
                    ? hasFilters ? "No open order matches your search or filters." : "New orders appear here as soon as guests place them."
                    : hasFilters ? "No past order matches your search, filters or dates." : "Orders move here once they are served, delivered or cancelled."}
                </p>
                {(search || statusFilter !== "all" || typeFilter !== "all" || startDate || endDate) && (
                  <button type="button" onClick={clearFilters} className="min-h-10 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Clear All Filters
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {activeTab === "archived" && archivedOrders.length >= archivedPages * PAST_PAGE && (
        <div className="px-4 pb-6 text-center text-xs text-zinc-500 sm:px-6">
          <p>Showing the latest {archivedOrders.length} past orders. Search and the total above cover only these.</p>
          <button type="button" disabled={loadingArchived} onClick={() => { setArchivedPages((n) => n + 1); fetchArchivedOrders() }} className="mt-1 min-h-10 font-semibold text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400">
            {loadingArchived ? "Loading…" : "Show older orders"}
          </button>
        </div>
      )}

      {/* ── Expandable Itemized Receipt Drawer / Dialog ──────────────────────── */}
      <Dialog
        open={Boolean(selectedReceiptOrder)}
        onOpenChange={(open) => !open && setSelectedReceiptOrder(null)}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-0 overflow-hidden shadow-2xl">
          {selectedReceiptOrder && (
            <div className="flex flex-col max-h-[85dvh]">
              <div className="flex-1 overflow-y-auto bg-zinc-50 dark:bg-zinc-900/60">
                <WhoOrdered order={selectedReceiptOrder} />
                <BillView orderId={selectedReceiptOrder.id} footer={resolveOps(currentOutlet?.operations).receiptFooter || undefined} showSetupHints />
              </div>

              {/* Receipt Footer Controls */}
              <div className="p-4 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <Button
                  variant="outline"
                  onClick={() => setSelectedReceiptOrder(null)}
                  className="text-xs cursor-pointer"
                >
                  Close
                </Button>

                <Button
                  onClick={handlePrintReceipt}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-1.5 shadow-sm cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print bill</span>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Order Customer Feedback Dialog ──────────────────────────────────── */}
      <Dialog
        open={Boolean(selectedFeedbackOrder)}
        onOpenChange={(open) => !open && setSelectedFeedbackOrder(null)}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-0 overflow-hidden shadow-2xl">
          {selectedFeedbackOrder && (
            <div className="flex flex-col">
              {/* Header */}
              <div className="p-5 bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                    <Star className="w-5 h-5 fill-amber-500" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-zinc-900 dark:text-white">Diner Feedback & Rating</h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {selectedFeedbackOrder.tableNumber ? `Table ${selectedFeedbackOrder.tableNumber}` : (selectedFeedbackOrder.customerName || "Takeaway")} • #{selectedFeedbackOrder.id.slice(-6).toUpperCase()}
                    </p>
                  </div>
                </div>
              </div>

              {/* Content */}
              <div className="p-6 space-y-4">
                {selectedFeedbackOrder.feedback ? (
                  <div className="space-y-4">
                    {/* Rating Stars Banner */}
                    <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between shadow-xs">
                      <div>
                        <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-semibold block">
                          Customer Score
                        </span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-2xl font-bold text-amber-500 dark:text-amber-400">
                            {selectedFeedbackOrder.feedback.rating}.0
                          </span>
                          <span className="text-xs text-zinc-500">/ 5.0</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={cn(
                              "w-5 h-5",
                              star <= selectedFeedbackOrder.feedback!.rating
                                ? "text-amber-500 fill-amber-500"
                                : "text-zinc-300 dark:text-zinc-700 fill-zinc-200 dark:fill-zinc-800"
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Predefined Quick Tags */}
                    {selectedFeedbackOrder.feedback.tags && selectedFeedbackOrder.feedback.tags.length > 0 && (
                      <div>
                        <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2 block">
                          Highlights & Tags
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedFeedbackOrder.feedback.tags.map((tag, i) => (
                            <span
                              key={i}
                              className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                            >
                              ✨ {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Custom Diner Comment */}
                    <div>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2 block">
                        Diner's Review Comment
                      </label>
                      {selectedFeedbackOrder.feedback.comment ? (
                        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-700 dark:text-zinc-200 italic leading-relaxed">
                          "{selectedFeedbackOrder.feedback.comment}"
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-500 italic">No written comment left by diner.</p>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-900 flex items-center justify-between text-xs text-zinc-500">
                      <span>Submitted on</span>
                      <span>{formatDateTime(selectedFeedbackOrder.feedback.submittedAt)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center text-zinc-500 space-y-2">
                    <MessageSquare className="w-10 h-10 mx-auto text-zinc-500" />
                    <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                      No feedback submitted yet
                    </p>
                    <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                      The diner has not submitted a rating or review for {selectedFeedbackOrder.tableNumber ? `Table ${selectedFeedbackOrder.tableNumber}` : "this order"} yet.
                    </p>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
                <Button
                  variant="outline"
                  onClick={() => setSelectedFeedbackOrder(null)}
                  className="text-xs cursor-pointer"
                >
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Cancel Order Dialog ────────────────────────────────────────────── */}
      <Dialog open={Boolean(cancellingOrder)} onOpenChange={(open) => !open && setCancellingOrder(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-base">
            <XCircle className="w-5 h-5" />
            <span>Cancel Order #{cancellingOrder?.id.slice(-6).toUpperCase()}</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Cancelling this order is an audited action. If the order was already paid, a refund request will automatically be created.
          </p>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Mandatory Cancellation Reason</label>
            <Input
              placeholder="e.g. Diner changed mind, kitchen stock issue"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setCancellingOrder(null)} className="text-xs cursor-pointer">
              Back
            </Button>
            <Button
              size="sm"
              disabled={!cancelReason.trim() || submittingDialog}
              onClick={async () => {
                if (cancellingOrder && cancelReason.trim() && !submittingDialog) {
                  setSubmittingDialog(true)
                  try {
                    await cancelOrder(cancellingOrder.id, cancelReason.trim())
                    setCancellingOrder(null)
                  } catch (e) {
                    toast.error(errMsg(e, 'Failed to cancel order'))
                  } finally {
                    setSubmittingDialog(false)
                  }
                }
              }}
              className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
            >
              Confirm Cancellation
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Process Refund Dialog ──────────────────────────────────────────── */}
      <Dialog open={Boolean(refundOrder)} onOpenChange={(open) => !open && setRefundOrder(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-bold text-base">
            <RotateCcw className="w-5 h-5" />
            <span>Process Refund for Order #{refundOrder?.id.slice(-6).toUpperCase()}</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Total Order Amount: ₹{Number(refundOrder?.totalAmount || 0).toFixed(2)} | Already Refunded: ₹{Number(refundOrder?.refundAmount || 0).toFixed(2)}
          </p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Refund Amount (₹)</label>
              <Input
                type="number"
                max={maxRefund}
                step="0.01"
                placeholder="Amount"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Refund Settlement Method</label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as 'COUNTER_CASH' | 'GATEWAY_VERIFIED' | 'RAZORPAY')}
                className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2 text-xs text-zinc-900 dark:text-zinc-200 focus:outline-none"
              >
                {refundOrder?.paymentMethod === "ONLINE" && <option value="RAZORPAY">Refund to the guest through Razorpay (to the card or UPI they paid with)</option>}
                <option value="COUNTER_CASH">Cash returned at the counter</option>
                <option value="GATEWAY_VERIFIED">Returned by UPI or bank transfer (you send it yourself)</option>
              </select>
              <p className="mt-1 text-[11px] text-zinc-500">{refundMethod === "RAZORPAY" ? "Pangat sends the money back through your Razorpay account and issues the credit note. Razorpay normally returns it to the guest within 5 to 7 working days." : "Pangat records the refund and issues the credit note. It does not send money: return it to the guest yourself."}</p>
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Refund Reason</label>
              <Input
                placeholder="e.g. Overcharged, cancelled by guest"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setRefundOrder(null)} className="text-xs cursor-pointer">
              Back
            </Button>
            <Button
              size="sm"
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
                    toast.error(errMsg(e, 'Failed to process refund'))
                  } finally {
                    setSubmittingDialog(false)
                  }
                }
              }}
              className="bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer"
            >
              Confirm Refund
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

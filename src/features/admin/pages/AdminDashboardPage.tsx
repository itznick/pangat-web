import { useConnectionStore } from "@/lib/connection"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { elapsedMs, minutesLabel, useNow } from "@/lib/time"
import { lazy, Suspense, useState, useCallback, useMemo } from "react"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { useKdsStore } from "@/stores/useKdsStore"
import { api, errMsg } from "@/lib/api"
import { keyFor, releaseKey } from "@/lib/idempotency"
import { inr, billTotals, linePaise, rupees } from "@/lib/money"
import { CustomizationDrawer } from "@/features/diner/components/CustomizationDrawer"
import { ZeroStateCard } from "../components/ZeroStateCard"
import { GoLiveChecklist } from "../components/GoLiveChecklist"
const AddOutletModal = lazy(() => import("../components/AddOutletModal").then((m) => ({ default: m.AddOutletModal })))
import {
  TrendingUp,
  Users,
  Timer,
  FileStack,
  ArrowUpRight,
  IndianRupee,
  Plus,
  Package,
  CheckCircle2,
  XCircle,
  X,
  Zap,
  Clock,
} from "lucide-react"
import { cn, isSameTableNumber } from "@/lib/utils"
import { TableDrawer } from "../components/dashboard/TableDrawer"
import { PaymentBreakdownWidget } from "../components/dashboard/PaymentBreakdownWidget"
import type { Table, Order, TableStatus, MenuItem, SelectedModifier } from "@/types/domain"

// ── Metric Card ────────────────────────────────────────────────────────────────

interface MetricCardProps {
  title: string
  value: string | number
  subtitle: string
  icon: typeof TrendingUp
  trend?: number
  accentClass: string
  bgClass: string
  iconBgClass: string
}

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accentClass,
  bgClass,
  iconBgClass,
}: MetricCardProps) {
  return (
    <div className={cn("console-card min-w-0 rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between transition-all hover:-translate-y-0.5 dark:hover:border-white/[0.14]")} data-tone={bgClass ? "tinted" : undefined}>
      <div className="flex items-start justify-between gap-2">
        <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0", iconBgClass)}>
          <Icon className={cn("h-4.5 w-4.5", accentClass)} />
        </div>
        {trend !== undefined && (
          <div
            className={cn(
              "flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border",
              trend >= 0
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
                : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20"
            )}
          >
            <ArrowUpRight className={cn("h-3 w-3", trend < 0 && "rotate-90")} />
            <span>{Math.abs(trend)}%</span>
          </div>
        )}
      </div>
      <div className="mt-2.5">
        <p className="font-heading break-words text-[1.3rem] min-[400px]:text-[1.5rem] sm:text-[1.7rem] font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50">{value}</p>
        <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mt-1">{title}</p>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
      </div>
    </div>
  )
}

// ── Quick Walk-in Dialog ───────────────────────────────────────────────────────

interface WalkInDialogProps {
  open: boolean
  onClose: () => void
}

interface WalkInLine {
  key: string
  menuItemId: string
  name: string
  price: number
  mods: SelectedModifier[]
  qty: number
  notes: string
}

function WalkInDialog({ open, onClose }: WalkInDialogProps) {
  const tables = useAdminStore((s) => s.tables)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const menuItems = useAdminStore((s) => s.menuItems)
  const restaurant = useAdminStore((s) => s.restaurant)
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const [orderType, setOrderType] = useState<"DINE_IN" | "TAKEAWAY">("DINE_IN")
  const [selectedTable, setSelectedTable] = useState<string>("")
  // One line per dish and add-on choice (T-094): a dish with add-ons opens the same picker guests use
  const [lines, setLines] = useState<WalkInLine[]>([])
  const [customizing, setCustomizing] = useState<MenuItem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dishSearch, setDishSearch] = useState("")
  const [error, setError] = useState<string | null>(null)
  // The service charge is optional: staff add it only when the guest asks for it (CCPA guidelines, 4 July 2022)
  const [addService, setAddService] = useState(false)
  const servicePct = Number(restaurant.serviceChargePercentage ?? 0)

  // The same rule as the table map: free means no open order and not marked occupied by hand
  const vacantTables = tables.filter((t) => t.status !== "OCCUPIED" && !activeOrders.some((o) => isSameTableNumber(o.tableNumber, t.tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED"))

  // The bill the kitchen ticket will carry: in paise, with GST and service charge, exactly as the server prices it (T-094, T-095)
  const totals = useMemo(() => {
    const subtotalPaise = lines.reduce((sum, l) => sum + linePaise(l.price, l.mods.map((m) => m.price), l.qty), 0)
    return billTotals(subtotalPaise, restaurant.gstPercentage ?? 5, addService && servicePct > 0 ? servicePct : 0)
  }, [lines, restaurant.gstPercentage, addService, servicePct])

  const itemCount = lines.reduce((s, l) => s + l.qty, 0)
  const qtyOf = (id: string) => lines.filter((l) => l.menuItemId === id).reduce((s, l) => s + l.qty, 0)

  const addLine = (item: MenuItem, mods: SelectedModifier[], qty: number, notes = "") => {
    const key = `${item.id}|${mods.map((m) => `${m.modifierId ?? ""}:${m.name}`).join(",")}|${notes}`
    setLines((prev) => {
      const found = prev.find((l) => l.key === key)
      if (found) return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l))
      return [...prev, { key, menuItemId: item.id, name: item.name, price: item.price, mods, qty, notes }]
    })
  }

  const addOne = (item: MenuItem) => {
    if ((item.modifiers || []).length > 0) setCustomizing(item)
    else addLine(item, [], 1)
  }

  const removeOne = (id: string) => {
    setLines((prev) => {
      const idx = prev.map((l) => l.menuItemId).lastIndexOf(id)
      if (idx < 0) return prev
      const next = [...prev]
      if (next[idx].qty > 1) next[idx] = { ...next[idx], qty: next[idx].qty - 1 }
      else next.splice(idx, 1)
      return next
    })
  }

  const handleConfirm = async () => {
    if (submitting) return // a second click while the first is in flight must not create a second order
    const targetTable = orderType === "DINE_IN" ? tables.find((t) => t.id === selectedTable) : undefined
    if (orderType === "DINE_IN" && !targetTable) return
    if (!currentOutlet?.slug) {
      setError("No outlet is selected, so the order was not placed. Choose an outlet and try again.")
      return
    }

    const orderItems = lines.map((l) => ({
      menuItemId: l.menuItemId,
      name: l.name,
      price: l.price,
      quantity: l.qty,
      selectedModifiers: l.mods.map((m) => ({ name: m.name, price: m.price, modifierId: m.modifierId })),
      ...(l.notes ? { notes: l.notes } : {}),
    }))

    const scope = `walkin:${currentOutlet.slug}`
    const body = {
      restaurantSlug: currentOutlet.slug,
      orderType,
      ...(targetTable ? { tableNumber: targetTable.tableNumber } : {}),
      paymentMethod: 'PAY_AT_COUNTER' as const,
      ...(addService && servicePct > 0 ? { addServiceCharge: true } : {}),
      items: orderItems,
    }
    setSubmitting(true)
    setError(null)
    try {
      // the same attempt (retry after a timeout) reuses the key, so the server returns the original order, not a duplicate
      const created = await api.orders.create(body, keyFor(scope, body))
      releaseKey(scope)
      useAdminStore.getState().addOrder(created)
      if (targetTable) useAdminStore.getState().updateTableStatus(targetTable.id, 'PREPPING')
      // close only on success; the form is kept on failure so nothing has to be re-entered
      onClose()
      setSelectedTable("")
      setLines([])
      setAddService(false)
    } catch (err) {
      setError(errMsg(err, "The order could not be placed. Nothing was sent to the kitchen. Check the details and try again."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
    {/* While the add-on picker is open the dialog steps aside (two modals would fight over focus); its state is kept */}
    <Dialog open={open && customizing === null} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg bg-[#ffffff] dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Plus className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-zinc-100">
                Quick Walk-in Order
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-400">
                Choose dine-in or parcel, add items, and fire to kitchen.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Dine-in or parcel (T-094) */}
          <div role="radiogroup" aria-label="Order type" className="grid grid-cols-2 gap-2">
            {([["DINE_IN", "Dine-in"], ["TAKEAWAY", "Parcel"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={orderType === value}
                onClick={() => setOrderType(value)}
                className={cn(
                  "h-9 rounded-xl border text-sm font-bold transition-all",
                  orderType === value
                    ? "bg-emerald-600 border-emerald-500 text-white"
                    : "bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Table selector */}
          {orderType === "DINE_IN" && (
            <div>
              <label className="text-xs font-semibold text-zinc-400 mb-2 block">
                Select Table
              </label>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {vacantTables.length === 0 ? (
                  <p className="col-span-6 text-xs text-zinc-500 text-center py-4">
                    No vacant tables available.
                  </p>
                ) : (
                  vacantTables.map((t) => (
                    <button
                      key={t.id}
                      aria-pressed={selectedTable === t.id}
                      aria-label={`Table ${t.tableNumber}`}
                      onClick={() => setSelectedTable(t.id)}
                      className={cn(
                        "h-10 rounded-xl border text-sm font-bold transition-all",
                        selectedTable === t.id
                          ? "bg-emerald-600 border-emerald-500 text-white shadow-lg shadow-emerald-900/40"
                          : "bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-slate-400 dark:hover:border-zinc-600"
                      )}
                    >
                      {t.tableNumber}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Menu quick-add */}
          <div>
            <label htmlFor="walkin-dish-search" className="text-xs font-semibold text-zinc-400 mb-2 block">
              Add Items
            </label>
            <input
              id="walkin-dish-search"
              type="search"
              value={dishSearch}
              onChange={(e) => setDishSearch(e.target.value)}
              placeholder="Search dishes"
              className="mb-2 h-9 w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent px-3 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-zinc-500"
            />
            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {menuItems
                // a dish already in the order stays listed when it sells out, so it can be taken off
                .filter((m) => (m.isAvailable || qtyOf(m.id) > 0) && (!dishSearch.trim() || m.name.toLowerCase().includes(dishSearch.trim().toLowerCase())))
                .map((item) => {
                  const qty = qtyOf(item.id)
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-2 border-b border-zinc-200 dark:border-zinc-800/60"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200 leading-snug">{item.name}</p>
                        <p className="text-[11px] text-zinc-500">₹{rupees(item.price)}{(item.modifiers || []).length > 0 ? " · has add-ons" : ""}{item.isAvailable ? "" : " · sold out, take it off"}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {qty > 0 && (
                          <>
                            <button
                              aria-label={`Remove one ${item.name}`}
                              onClick={() => removeOne(item.id)}
                              className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 flex items-center justify-center text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors text-sm font-bold"
                            >
                              −
                            </button>
                            <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 w-4 text-center">{qty}</span>
                          </>
                        )}
                        <button
                          aria-label={`Add one ${item.name}`}
                          disabled={!item.isAvailable}
                          onClick={() => addOne(item)}
                          className={cn(
                            "w-10 h-10 rounded-lg border flex items-center justify-center text-sm font-bold transition-colors",
                            qty > 0
                              ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-400 hover:bg-emerald-600/30"
                              : "bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-700"
                          )}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>

          {servicePct > 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 dark:border-zinc-800 px-3 py-2 text-xs text-slate-700 dark:text-zinc-300">
              <input type="checkbox" checked={addService} onChange={(e) => setAddService(e.target.checked)} className="h-5 w-5 shrink-0 accent-emerald-500" />
              <span>Guest asked for the {servicePct}% service charge <span className="text-slate-500 dark:text-zinc-500">(optional, never added by default)</span></span>
            </label>
          )}

          {/* Cart summary */}
          {itemCount > 0 && (
            <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
              <span className="text-xs font-semibold text-emerald-300">
                {itemCount} item{itemCount !== 1 ? "s" : ""} in order
              </span>
              <span className="text-right">
                <span className="block text-sm font-black text-emerald-400">₹{rupees(totals.total)}</span>
                <span className="block text-[11px] text-emerald-300/80">
                  incl. GST ₹{rupees(totals.gst)}{totals.serviceCharge > 0 ? ` and service ₹${rupees(totals.serviceCharge)}` : ""}
                </span>
              </span>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-100 dark:bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-300">{error}</p>
        )}
        <DialogFooter>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={(orderType === "DINE_IN" && !selectedTable) || itemCount === 0 || submitting}
            className="px-4 py-2 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white border border-emerald-500/50 transition-colors shadow-lg shadow-emerald-900/30 flex items-center gap-2"
          >
            <Zap className="h-3.5 w-3.5" />
            {submitting ? "Sending…" : "Fire to Kitchen"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
      <CustomizationDrawer
        item={customizing}
        open={customizing !== null}
        onClose={() => setCustomizing(null)}
        onConfirm={(mods, notes, quantity) => {
          if (customizing) addLine(customizing, mods, quantity, notes.trim())
          setCustomizing(null)
        }}
      />
    </>
  )
}

// ── Out of Stock Toggle Popover ─────────────────────────────────────────────

interface StockTogglePanelProps {
  open: boolean
  onClose: () => void
}

function StockTogglePanel({ open, onClose }: StockTogglePanelProps) {
  const menuItems = useAdminStore((s) => s.menuItems)
  const toggleMenuAvailability = useAdminStore((s) => s.toggleMenuAvailability)

  useEscapeKey(open, onClose)

  // One source of truth: the dish's own availability. This used to flip the kitchen's list and the menu separately, each with its
  // own request, so a dish already hidden showed "In stock" and a tap could leave the two disagreeing.
  const handleToggle = (id: string) => {
    const item = menuItems.find((m) => m.id === id)
    if (!item) return
    const goingOut = item.isAvailable
    void toggleMenuAvailability(id)
    useKdsStore.setState((st) => {
      const next = new Set(st.outOfStockIds)
      if (goingOut) next.add(id)
      else next.delete(id)
      return { outOfStockIds: next }
    })
  }

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-40 transition-opacity duration-200",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={onClose}
      />
      <div
        // T-071: a closed panel is hidden from screen readers and the keyboard, not only from the eye
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "absolute top-full left-0 right-0 mt-2 sm:left-auto sm:right-0 sm:w-80 sm:max-w-[340px] bg-[#ffffff] dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded-2xl shadow-2xl z-50 overflow-hidden transition-all duration-200",
          open
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 -translate-y-2 pointer-events-none"
        )}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-800">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">Stock Availability</p>
            <p className="text-[11px] text-zinc-500">Mark items in/out of stock instantly</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock panel"
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {menuItems.map((item) => {
            const isOutOfStock = !item.isAvailable
            return (
              <button
                key={item.id}
                onClick={() => handleToggle(item.id)}
                className={cn(
                  "w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition-all",
                  isOutOfStock
                    ? "bg-rose-50 dark:bg-rose-950/30 border-rose-500/40 hover:border-rose-500/60"
                    : "bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-700/60 hover:border-slate-400 dark:hover:border-zinc-600"
                )}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200 truncate">{item.name}</p>
                  <p className="text-[10px] text-zinc-500">{inr(item.price)}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                  <span
                    className={cn(
                      "text-[10px] font-bold px-1.5 py-0.5 rounded border",
                      isOutOfStock
                        ? "text-rose-700 dark:text-rose-300 bg-rose-500/20 border-rose-500/30"
                        : "text-emerald-800 dark:text-emerald-300 bg-emerald-500/20 border-emerald-500/30"
                    )}
                  >
                    {isOutOfStock ? "Out of Stock" : "In Stock"}
                  </span>
                  {isOutOfStock ? (
                    <XCircle className="h-4 w-4 text-rose-400" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

// ── Main Dashboard Page ────────────────────────────────────────────────────────

export function AdminDashboardPage() {
  const restaurant = useAdminStore((s) => s.restaurant)
  const authUser = useAuthStore((s) => s.user)
  const todaySales = useAdminStore((s) => s.todaySales)
  const todayTotals = useAdminStore((s) => s.todayTotals)
  const ordersLoadFailed = useAdminStore((s) => s.ordersLoadFailed)
  const tablesLoadFailed = useAdminStore((s) => s.tablesLoadFailed)
  const tables = useAdminStore((s) => s.tables)
  const dataLoading = useAdminStore((s) => s.isLoading)
  const connStatus = useConnectionStore((s) => s.status)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const outlets = useAuthStore((s) => s.outlets)

  const [selectedTable, setSelectedTable] = useState<Table | null>(null)
  const [showWalkIn, setShowWalkIn] = useState(false)
  const [showStockToggle, setShowStockToggle] = useState(false)
  const [addOutletOpen, setAddOutletOpen] = useState(false)

  // Helper: compute true live status based on real kitchen & settlement state
  const getTableEffectiveStatus = useCallback(
    (table: Table): TableStatus => {
      const ordersForTable = activeOrders.filter((o) => isSameTableNumber(o.tableNumber, table.tableNumber))
      const openOrders = ordersForTable.filter(
        (o) => o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED"
      )

      if (openOrders.length > 0) {
        // If kitchen is actively preparing/received, it is PREPPING
        const isCooking = openOrders.some(
          (o) => o.orderStatus === "RECEIVED" || o.orderStatus === "PREPARING"
        )
        if (isCooking) return "PREPPING"

        // Kitchen is done (READY). If unpaid tab exists -> OCCUPIED
        const hasUnpaid = openOrders.some((o) => o.paymentStatus === "PENDING")
        if (hasUnpaid) return "OCCUPIED"

        // Food is ready/served, and bill is settled!
        return "SERVED"
      }

      // If no open orders, check if manually marked OCCUPIED (e.g. guests seated before order)
      if (table.status === "OCCUPIED") {
        return "OCCUPIED"
      }

      // No open orders and not explicitly occupied -> VACANT
      return "VACANT"
    },
    [activeOrders]
  )

  const occupiedCount = tables.filter((t) => getTableEffectiveStatus(t) !== "VACANT").length
  const vacantCount = tables.filter((t) => getTableEffectiveStatus(t) === "VACANT").length

  // Helper: get active order for a table (most recent non-completed)
  const getTableOrder = useCallback(
    (tableNumber: string): Order | undefined =>
      activeOrders.find(
        (o) => isSameTableNumber(o.tableNumber, tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED"
      ),
    [activeOrders]
  )

  const now = useNow()
  const elapsedLabel = (createdAt: Date | string): string => minutesLabel((elapsedMs(createdAt, undefined, now) ?? 0) / 60_000)

  const statusColors: Record<TableStatus, string> = {
    VACANT:   "bg-white dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 shadow-sm",
    OCCUPIED: "bg-rose-50 dark:bg-rose-500/20 border-rose-200 dark:border-rose-500/50 text-rose-800 dark:text-rose-300 font-bold shadow-sm",
    PREPPING: "bg-amber-50 dark:bg-amber-500/20 border-amber-200 dark:border-amber-500/50 text-amber-800 dark:text-amber-300 font-bold shadow-sm",
    SERVED:   "bg-emerald-50 dark:bg-emerald-500/20 border-emerald-200 dark:border-emerald-500/50 text-emerald-800 dark:text-emerald-300 font-bold shadow-sm",
  }

  return (
    <div className="flex flex-col h-full overflow-auto bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* ── Page Header ───────────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800 gap-3">
        <div>
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink className="text-zinc-500 dark:text-zinc-400 text-xs">Admin</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="text-zinc-900 dark:text-zinc-100 font-medium text-xs">Dashboard</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <h1 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">Live Cockpit</h1>
        </div>

        {/* Header Actions */}
        <div className="relative flex items-center flex-wrap gap-2 w-full sm:w-auto">
          {/* Live badge: driven by the same connection state as the warning banner (T-067) */}
          {connStatus === "offline" || connStatus === "reconnecting" ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30" role="status">
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{connStatus === "offline" ? "Offline" : "Reconnecting"}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30" role="status">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Live</span>
            </div>
          )}

          {/* Stock Status Quick Toggle */}
          <div className="sm:relative">
            <button
              onClick={() => setShowStockToggle((p) => !p)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-10",
                showStockToggle
                  ? "bg-rose-600/20 border-rose-500/60 text-rose-600 dark:text-rose-300"
                  : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600 hover:text-zinc-900 dark:hover:text-zinc-100"
              )}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Stock Status</span>
            </button>
            <StockTogglePanel
              open={showStockToggle}
              onClose={() => setShowStockToggle(false)}
            />
          </div>

          {/* Quick Walk-in Order */}
          <button
            onClick={() => setShowWalkIn(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white border border-emerald-500/50 shadow-md shadow-emerald-950/20 transition-all cursor-pointer min-h-10 ml-auto sm:ml-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Walk-in Order</span>
          </button>
        </div>
      </div>

      <div className="flex-1 p-3.5 sm:p-6 space-y-5 sm:space-y-6">
        {!restaurant && (!outlets || outlets.length === 0) ? (
          <div className="py-6">
            <ZeroStateCard onAddOutlet={() => setAddOutletOpen(true)} />
            {addOutletOpen && (
              <Suspense fallback={null}>
                <AddOutletModal open onClose={() => setAddOutletOpen(false)} />
              </Suspense>
            )}
          </div>
        ) : (
          <>
            {restaurant?.id && <GoLiveChecklist outletId={restaurant.id} role={authUser?.role} />}

            {/* ── Metric Cards ──────────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard
            title="Today's Sales"
            value={ordersLoadFailed && !todayTotals ? "–" : inr(todayTotals?.netSales ?? todaySales.totalRevenue)}
            subtitle={ordersLoadFailed && !todayTotals ? "Couldn't load today's orders" : "Paid bills, after refunds"}
            icon={IndianRupee}
            accentClass="text-emerald-600 dark:text-emerald-400"
            bgClass="bg-white dark:bg-emerald-950/20 border-zinc-200 dark:border-zinc-800"
            iconBgClass="bg-emerald-500/15"
          />
          <MetricCard
            title="Orders Today"
            value={ordersLoadFailed && !todayTotals ? "–" : (todayTotals?.orders ?? todaySales.totalCovers)}
            subtitle="Not counting cancelled"
            icon={Users}
            accentClass="text-blue-600 dark:text-blue-400"
            bgClass="bg-white dark:bg-blue-950/20 border-zinc-200 dark:border-zinc-800"
            iconBgClass="bg-blue-500/15"
          />
          <MetricCard
            title="Avg. Prep Time"
            value={todaySales.avgPrepTimeMinutes > 0 ? `${todaySales.avgPrepTimeMinutes}m` : "–"}
            subtitle="Per kitchen ticket"
            icon={Timer}
            accentClass="text-amber-600 dark:text-amber-400"
            bgClass="bg-white dark:bg-amber-950/20 border-zinc-200 dark:border-zinc-800"
            iconBgClass="bg-amber-500/15"
          />
          <MetricCard
            title="Active KOTs"
            value={todaySales.activeKotCount}
            subtitle="Open kitchen tickets"
            icon={FileStack}
            accentClass="text-violet-600 dark:text-violet-400"
            bgClass="bg-white dark:bg-violet-950/20 border-zinc-200 dark:border-zinc-800"
            iconBgClass="bg-violet-500/15"
          />
        </div>

        {/* ── Split Layout ──────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-[3fr_2fr] gap-5 items-stretch">
          {/* ── Left Column (60%) ─────────────────────────────────────────────── */}
          <div className="flex flex-col min-w-0">
            {/* Interactive Table Heatmap */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex-1 flex flex-col shadow-xs">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Floor Table Heatmap</h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Tap any table to view active order & actions</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded bg-zinc-300 dark:bg-zinc-700" />
                    Vacant ({vacantCount})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded bg-rose-500" />
                    Active ({occupiedCount})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 flex-1 content-start">
                {tables.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-xs text-zinc-500" aria-live="polite">
                    {dataLoading
                      ? "Loading tables…"
                      : tablesLoadFailed
                      ? "Your tables could not be loaded. Check your connection and refresh."
                      : "No tables configured for this branch yet. Use Floor & Tables to generate or manage table batches."}
                  </div>
                ) : (
                  tables.map((table) => {
                    const currentStatus = getTableEffectiveStatus(table)
                    const order = getTableOrder(table.tableNumber)
                    const elapsed = order ? elapsedLabel(order.createdAt) : null
                    const unbilled =
                      order && order.paymentStatus === "PENDING"
                        ? order.totalAmount
                        : null
                    const isActive = currentStatus !== "VACANT"

                    return (
                      <button
                        key={table.id}
                        onClick={() => isActive && setSelectedTable({ ...table, status: currentStatus })}
                        className={cn(
                          "rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1 transition-all duration-150 min-h-[72px]",
                          statusColors[currentStatus],
                          isActive
                            ? "hover:scale-[1.03] hover:shadow-md cursor-pointer ring-0 hover:ring-1 hover:ring-white/10"
                            : "cursor-default opacity-85"
                        )}
                        title={isActive ? `Table ${table.tableNumber} (${currentStatus}) — click to view order` : undefined}
                      >
                        <span className="text-sm font-bold leading-none">
                          {table.tableNumber}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider opacity-85">
                          {currentStatus}
                        </span>
                        {elapsed && (
                          <div className="flex items-center gap-0.5 mt-0.5">
                            <Clock className="h-2.5 w-2.5 opacity-70" />
                            <span className="text-[10px] font-medium">{elapsed}</span>
                          </div>
                        )}
                        {unbilled != null && (
                          <span className="text-[10px] font-semibold opacity-90 mt-0.5 tabular-nums">
                            {inr(unbilled)}
                          </span>
                        )}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          {/* ── Right Column (40%) ─────────────────────────────────────────────── */}
          <div className="flex flex-col gap-5">
            <PaymentBreakdownWidget />
          </div>
        </div>
        </>
        )}
      </div>

      {/* ── Overlays / Drawers ──────────────────────────────────────────────────── */}
      <TableDrawer
        table={selectedTable}
        onClose={() => setSelectedTable(null)}
      />
      <WalkInDialog open={showWalkIn} onClose={() => setShowWalkIn(false)} />
    </div>
  )
}

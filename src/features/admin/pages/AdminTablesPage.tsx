import { lazy, Suspense, useEffect, useState } from "react"
import { toast } from "@/components/ui/toast"
import { api, errMsg } from "@/lib/api"
import { LimitOverrideDialog, isLimitRefusal, useCanOverrideLimits } from "@/components/console/LimitOverrideDialog"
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
import { useBilling } from "@/features/subscriptions/billing"
import { QrCode, RefreshCw, RotateCcwKey, LayoutGrid, CheckCircle2, Plus, Trash2, Loader2, AlertCircle, Printer } from "lucide-react"
import { cn, isSameTableNumber } from "@/lib/utils"
import type { TableStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
const QrKitModal = lazy(() => import("../components/qr/QrKitModal").then((m) => ({ default: m.QrKitModal })))

const STATUS_CONFIG: Record<TableStatus, { label: string; bg: string; border: string; text: string; badge: string }> = {
  VACANT: {
    label: "Vacant",
    bg: "bg-white dark:bg-zinc-900/70 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 shadow-xs",
    border: "border-zinc-200 dark:border-zinc-800",
    text: "text-zinc-700 dark:text-zinc-300 font-bold",
    badge: "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700",
  },
  OCCUPIED: {
    label: "Seated / to pay",
    bg: "bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50/80 dark:hover:bg-rose-950/30 shadow-xs",
    border: "border-rose-200 dark:border-rose-900/40",
    text: "text-rose-700 dark:text-rose-300 font-black",
    badge: "bg-rose-100 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
  },
  PREPPING: {
    label: "Prepping",
    bg: "bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50/80 dark:hover:bg-amber-950/30 shadow-xs",
    border: "border-amber-200 dark:border-amber-900/40",
    text: "text-amber-700 dark:text-amber-300 font-black",
    badge: "bg-amber-100 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  },
  SERVED: {
    label: "Served / Paid",
    bg: "bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/30 shadow-xs",
    border: "border-emerald-200 dark:border-emerald-900/40",
    text: "text-emerald-700 dark:text-emerald-300 font-black",
    badge: "bg-emerald-100 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  },
}

export function AdminTablesPage() {
  const tables = useAdminStore((s) => s.tables)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const updateTableStatus = useAdminStore((s) => s.updateTableStatus)
  const addTable = useAdminStore((s) => s.addTable)
  const deleteTable = useAdminStore((s) => s.deleteTable)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)

  const [filterStatus, setFilterStatus] = useState<TableStatus | "all">("all")
  const [notification, setNotification] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  // Adding and removing tables is for the owner and manager (the API refuses other roles)
  const role = useAuthStore((s) => s.user?.role)
  const canEditFloor = role === "SUPER_OWNER" || role === "STORE_MANAGER" || role === "PLATFORM_SUPER_ADMIN"
  const outletSlug = currentOutlet?.slug || "pangat"
  const outletName = currentOutlet?.name || "Pangat Dining"

  // Single Table QR Modal state
  const [selectedQrTable, setSelectedQrTable] = useState<string | null>(null)

  // Cards printed before each table had its own code no longer take orders: say so here until the owner confirms the new ones are out
  const outletId = currentOutlet?.id
  const [oldCards, setOldCards] = useState(false)
  const tablesLoadFailed = useAdminStore((s) => s.tablesLoadFailed)
  useEffect(() => {
    if (!outletId || !canEditFloor) return
    let alive = true
    api.restaurants.readiness(outletId).then(
      (d) => { if (alive) setOldCards(d.steps.some((s) => s.key === "qr" && s.status === "ATTENTION")) },
      () => {}, // the go-live checklist on the dashboard shows the same step
    )
    return () => { alive = false }
  }, [outletId, canEditFloor])
  const confirmNewCards = async () => {
    if (!outletId) return
    try {
      await api.restaurants.confirmStep(outletId, "qrPlaced", true)
      setOldCards(false)
      showNotification("Thanks! New QR cards are marked as placed")
    } catch (err) {
      toast.error(errMsg(err, "Could not save that. Please try again."))
    }
  }

  const [renewingId, setRenewingId] = useState<string | null>(null)
  const handleRenewQr = async (tableId: string, tableNumber: string) => {
    if (!window.confirm(`Make a new QR code for Table ${tableNumber}?\n\nThe card on the table now stops taking orders at once. You will need to print and place the new one.`)) return
    setRenewingId(tableId)
    try {
      const renewed = await api.tables.renewQr(tableId)
      useAdminStore.setState((s) => ({ tables: s.tables.map((t) => (t.id === tableId ? { ...t, qrToken: renewed.qrToken, qrCodeUrl: renewed.qrCodeUrl } : t)) }))
      setSelectedQrTable(tableNumber)
    } catch (err) {
      toast.error(errMsg(err, "Could not make a new code. Please try again."))
    } finally {
      setRenewingId(null)
    }
  }

  // Master Batch Print Table QRs state
  const [batchPrintOpen, setBatchPrintOpen] = useState(false)

  // Compute live effective status aligned with open kitchen tickets and settlements
  const effectiveTables = tables.map((t) => {
    const tableOrders = activeOrders.filter((o) => isSameTableNumber(o.tableNumber, t.tableNumber))
    // a cancelled order is closed: it never keeps a table occupied
    const openOrders = tableOrders.filter((o) => o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED")
    if (openOrders.length > 0) {
      const hasCooking = openOrders.some(
        (o) => o.orderStatus === "RECEIVED" || o.orderStatus === "PREPARING"
      )
      if (hasCooking) return { ...t, status: "PREPPING" as TableStatus }
      const hasUnpaid = openOrders.some((o) => o.paymentStatus === "PENDING")
      return { ...t, status: (hasUnpaid ? "OCCUPIED" : "SERVED") as TableStatus }
    }
    if (t.status === "OCCUPIED") return { ...t, status: "OCCUPIED" as TableStatus }
    return { ...t, status: "VACANT" as TableStatus }
  })

  // Add Table Modal state
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [newTableNum, setNewTableNum] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  // Delete Table Modal / Confirmation state
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const filtered = filterStatus === "all" ? effectiveTables : effectiveTables.filter((t) => t.status === filterStatus)

  const counts = {
    all: effectiveTables.length,
    VACANT: effectiveTables.filter((t) => t.status === "VACANT").length,
    OCCUPIED: effectiveTables.filter((t) => t.status === "OCCUPIED").length,
    PREPPING: effectiveTables.filter((t) => t.status === "PREPPING").length,
    SERVED: effectiveTables.filter((t) => t.status === "SERVED").length,
  }

  const showNotification = (msg: string) => {
    setNotification(msg)
    setTimeout(() => setNotification(null), 3000)
  }

  const handleStatusChange = async (tableId: string, tableNumber: string, status: TableStatus) => {
    // Kitchen and bill states follow the table's orders; by hand a table can only be held (occupied) or freed. Say so, not "updated".
    const table = tables.find((t) => t.id === tableId)
    const hasOpenOrder = activeOrders.some((o) => isSameTableNumber(o.tableNumber, table?.tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED")
    if (hasOpenOrder) {
      toast.info(`Table ${tableNumber} has an open order, so its status follows that order. Settle or cancel the order to free the table.`)
      return
    }
    if (status === "PREPPING" || status === "SERVED") {
      toast.info(`Table ${tableNumber} has no open order. Choose Seated to hold it for guests who are seated.`)
      return
    }
    await updateTableStatus(tableId, status)
    showNotification(`Table ${tableNumber} updated to ${status}`)
  }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await fetchDashboardData()
    setIsRefreshing(false)
  }

  const handleOpenAddModal = () => {
    // Generate next table suggestion (e.g. T13 or OD05)
    const existingNums = tables
      .map((t) => t.tableNumber)
      .filter((n) => n.startsWith("T") && !n.startsWith("OD"))
      .map((n) => parseInt(n.replace("T", ""), 10))
      .filter((n) => !isNaN(n))

    const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 0
    const suggested = `T${String(maxNum + 1).padStart(2, "0")}`

    setNewTableNum(suggested)
    setAddError(null)
    setAddModalOpen(true)
  }

  // An authorised platform administrator can make an audited exception when the plan's table limit stops an add
  const canOverride = useCanOverrideLimits()
  // T-057: show plan usage and stop the Add button at the limit (the server enforces it either way)
  const billing = useBilling()
  const tableLimit = billing.usage.tableLimit
  const atTableLimit = tableLimit > 0 && tables.length >= tableLimit
  const [limitRefused, setLimitRefused] = useState<{ limit?: number; current?: number } | null>(null)
  const [overrideOpen, setOverrideOpen] = useState(false)

  const handleConfirmAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTableNum.trim()) return

    setIsAdding(true)
    setAddError(null)

    try {
      const created = await addTable(newTableNum.trim())
      setAddModalOpen(false)
      showNotification(`Table ${created.tableNumber} created successfully!`)
    } catch (err) {
      setLimitRefused(isLimitRefusal(err, "tables") ? (err.details as { limit?: number; current?: number }) : null)
      setAddError(errMsg(err, "Failed to create table"))
    } finally {
      setIsAdding(false)
    }
  }

  const handleDelete = async (tableId: string, tableNumber: string) => {
    const confirmed = window.confirm(`Are you sure you want to delete Table ${tableNumber}? This will also invalidate its diner QR code.`)
    if (!confirmed) return

    setDeletingId(tableId)
    try {
      await deleteTable(tableId)
      showNotification(`Table ${tableNumber} removed`)
    } catch (err) {
      toast.error(errMsg(err, "Failed to remove table"))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col min-h-full overflow-auto bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Page header */}
      <div className="sticky top-0 z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 sm:px-6 py-4 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800 gap-3">
        <div>
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem><BreadcrumbLink>Admin</BreadcrumbLink></BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem><BreadcrumbPage>Floor & Tables</BreadcrumbPage></BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-1">Floor & Table Management</h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap w-full sm:w-auto justify-start sm:justify-end">
          {notification && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg animate-in fade-in">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {notification}
            </span>
          )}

          <Button
            size="sm"
            onClick={() => setBatchPrintOpen(true)}
            variant="outline"
            className="flex-1 sm:flex-none gap-1.5 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer shadow-xs min-h-10"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print All QRs</span>
          </Button>

          {tableLimit > 0 && (
            <span className={cn("self-center text-xs font-medium tabular-nums", atTableLimit ? "text-amber-600 dark:text-amber-300" : "text-zinc-500")}>
              {tablesLoadFailed ? "–" : tables.length} of {tableLimit} tables
              {atTableLimit && !canOverride && (
                <> · <a href="/admin/subscription" className="underline underline-offset-2">Upgrade</a></>
              )}
            </span>
          )}
          {canEditFloor && (
          <Button
            size="sm"
            onClick={handleOpenAddModal}
            disabled={atTableLimit && !canOverride}
            title={atTableLimit && !canOverride ? "Your plan's table limit is reached. Upgrade to add more." : undefined}
            className="flex-1 sm:flex-none gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-xs min-h-10"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Table</span>
          </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="gap-2 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 text-xs shadow-xs min-h-10"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-6 space-y-5">
        {/* Status filter pills */}
        <div className="flex items-center gap-2 flex-wrap">
          {(["all", "VACANT", "OCCUPIED", "PREPPING", "SERVED"] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200 capitalize cursor-pointer min-h-10",
                filterStatus === status
                  ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-xs"
                  : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-zinc-900 dark:hover:text-zinc-200 shadow-xs"
              )}
            >
              {status === "all" ? "All Tables" : STATUS_CONFIG[status].label}
              <span className="ml-1.5 text-[10px] opacity-70">
                ({tablesLoadFailed ? "–" : counts[status]})
              </span>
            </button>
          ))}
        </div>

        {oldCards && (
          <div role="status" data-testid="old-cards" className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/[0.07] sm:flex-row sm:items-center">
            <QrCode className="hidden h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300 sm:block" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Print new QR cards for your tables</p>
              <p className="mt-0.5 text-[13px] leading-snug text-amber-900/80 dark:text-amber-100/80">Each table now has its own secure code, so nobody can order for another table by editing the link. Your old cards still open the menu but can’t take table orders.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button size="sm" onClick={() => setBatchPrintOpen(true)} className="min-h-10 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"><Printer className="mr-1.5 h-3.5 w-3.5" /> Print all cards</Button>
              <Button size="sm" variant="outline" onClick={() => void confirmNewCards()} className="min-h-10 text-xs font-semibold">New cards are placed</Button>
            </div>
          </div>
        )}

        {/* Table grid */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-3 sm:gap-4">
          {filtered.map((table) => {
            const config = STATUS_CONFIG[table.status]
            const displayName =
              /^\d+$/.test(table.tableNumber) ? `T${table.tableNumber}` : table.tableNumber
            const isOutdoor = displayName.toUpperCase().startsWith("OD")

            return (
              <div
                key={table.id}
                className={cn(
                  "rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all duration-200 relative group shadow-sm",
                  config.bg,
                  config.border
                )}
              >
                {/* Top: Table Identifier, Delete Button, and Status Badge */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className={cn("text-2xl font-black font-mono tracking-tight block leading-tight", config.text)}>
                        {displayName}
                      </span>
                      <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider block mt-0.5">
                        {isOutdoor ? "Outdoor Table" : "Indoor Table"}
                      </span>
                    </div>

                    {canEditFloor && (
                    <button
                      type="button"
                      onClick={() => handleDelete(table.id, displayName)}
                      disabled={deletingId === table.id}
                      className="md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 flex h-9 w-9 items-center justify-center -mr-2 -mt-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                      title="Delete table"
                      aria-label={`Delete table ${displayName}`}
                    >
                      {deletingId === table.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    )}
                  </div>

                  <div className="flex items-center">
                    <span className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider",
                      config.badge
                    )}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
                      {config.label}
                    </span>
                  </div>
                </div>

                {/* Middle: Prominent Full-Width QR Code Button */}
                <button
                  type="button"
                  onClick={() => setSelectedQrTable(table.tableNumber)}
                  className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 border border-emerald-500/30 hover:border-emerald-500/50 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs group/qr"
                  title={`View, download and print QR code standee for ${displayName}`}
                >
                  <QrCode className="h-4 w-4 shrink-0 text-emerald-400 transition-transform group-hover/qr:scale-110" />
                  <span className="truncate">QR code &amp; tent</span>
                </button>
                {canEditFloor && table.qrToken && (
                  <button
                    type="button"
                    onClick={() => void handleRenewQr(table.id, table.tableNumber)}
                    disabled={renewingId === table.id}
                    title="Use this if the card was lost, or someone is ordering with a photo of it"
                    aria-label={`New QR code for table ${displayName}`}
                    className="-my-1.5 inline-flex min-h-9 items-center gap-1.5 self-start text-[11px] font-semibold text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline disabled:opacity-60 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    {renewingId === table.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcwKey className="h-3 w-3" />}
                    Card lost or copied? New code
                  </button>
                )}

                {/* Bottom: Quick status change selector */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider block">
                    Update Status
                  </label>
                  <select
                    className="text-xs bg-white dark:bg-zinc-900 hover:bg-zinc-100/70 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 focus:border-emerald-500 rounded-xl px-2.5 py-1.5 text-zinc-900 dark:text-zinc-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500 w-full font-medium transition-colors shadow-xs"
                    value={table.status}
                    onChange={(e) => handleStatusChange(table.id, displayName, e.target.value as TableStatus)}
                  >
                    <option value="VACANT">Vacant</option>
                    <option value="OCCUPIED">Seated · to pay</option>
                    <option value="PREPPING">Prepping</option>
                    <option value="SERVED">Served · settled</option>
                  </select>
                </div>
              </div>
            )
          })}
        </div>

        {filtered.length === 0 && (
          <div className="py-20 flex flex-col items-center justify-center text-center bg-white dark:bg-zinc-900/50 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 shadow-xs">
            <LayoutGrid className="h-10 w-10 text-zinc-500 mb-3" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-300">{tablesLoadFailed ? "Your tables could not be loaded" : "No tables found"}</h3>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm">
              {tablesLoadFailed
                ? "Nothing has been deleted. Check your connection and press Refresh."
                : tables.length === 0
                ? "No tables configured for this outlet yet. Click 'Add Table' above to generate your first table."
                : "No tables currently match this filter. Select 'All Tables' to view the complete floor plan."}
            </p>
            {tablesLoadFailed ? null : tables.length === 0 ? (
              canEditFloor && (
              <Button
                size="sm"
                onClick={handleOpenAddModal}
                className="mt-4 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Your First Table
              </Button>
              )
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFilterStatus("all")}
                className="mt-4 text-xs border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
              >
                Show All Tables
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Add Table Dialog */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-6 shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-500" />
              Add Floor Table
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
              Create a new physical or virtual table. A unique diner QR code will be generated automatically.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmAdd} className="space-y-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Table Identifier
              </label>
              <Input
                value={newTableNum}
                onChange={(e) => setNewTableNum(e.target.value.toUpperCase())}
                placeholder="e.g. T13, OD05, VIP1"
                className="bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white font-mono text-sm font-bold uppercase tracking-wider"
                autoFocus
                required
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Tip: Use <strong>T01-T99</strong> for indoor tables, or <strong>OD01-OD99</strong> for outdoor seating.
              </p>
            </div>

            {addError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                <span>{addError}</span>
              </div>
            )}

            {limitRefused && canOverride && (
              <Button type="button" variant="outline" size="sm" onClick={() => setOverrideOpen(true)} className="w-full border-amber-400/60 text-amber-700 dark:text-amber-300" data-testid="override-open">
                Exceed plan limit (audited exception)…
              </Button>
            )}

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddModalOpen(false)}
                className="border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isAdding || !newTableNum.trim()}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                {isAdding ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Adding...
                  </>
                ) : (
                  "Create Table"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <LimitOverrideDialog
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        what={`Adding table ${newTableNum.trim() || ""} would take this outlet past its plan: ${limitRefused?.current ?? "?"} in use, limit ${limitRefused?.limit ?? "?"}.`}
        onConfirm={async (reason) => {
          const created = await addTable(newTableNum.trim(), reason)
          setOverrideOpen(false)
          setAddModalOpen(false)
          setLimitRefused(null)
          showNotification(`Table ${created.tableNumber} created with an audited limit exception`)
        }}
      />

      {/* Table QR cards: preview, download and print one table or the whole floor */}
      {(Boolean(selectedQrTable) || batchPrintOpen) && (
        <Suspense fallback={null}>
      <QrKitModal
        open
        onClose={() => {
          setSelectedQrTable(null)
          setBatchPrintOpen(false)
        }}
        outletName={outletName}
        outletSlug={outletSlug}
        upiVpa={currentOutlet?.upiVpa}
        tables={tables.map((t) => ({ label: t.tableNumber, token: t.qrToken }))}
        initial={Math.max(0, tables.findIndex((t) => t.tableNumber === selectedQrTable))}
      />
        </Suspense>
      )}
    </div>
  )
}

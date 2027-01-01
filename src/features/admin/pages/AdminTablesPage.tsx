import { lazy, Suspense, useEffect, useState } from "react"
import { toast } from "@/components/ui/toast"
import { api, errMsg } from "@/lib/api"
import { LimitOverrideDialog, isLimitRefusal, useCanOverrideLimits } from "@/components/console/LimitOverrideDialog"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { FilterChips } from "@/components/ui/chips"
import { TableTile } from "../components/TableTile"
import { nameOf, placeOf } from "@/lib/tableName"
import { EmptyState } from "@/components/ui/empty"
import { Banner, KnownStatus, ORDER_STATUS, PAYMENT_STATUS, TABLE_STATUS } from "@/components/ui/status"
import { inr } from "@/lib/money"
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
import { QrCode, RefreshCw, RotateCcwKey, LayoutGrid, Plus, Trash2, Loader2, Printer } from "lucide-react"
import { cn, isSameTableNumber } from "@/lib/utils"
import type { TableStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
const QrKitModal = lazy(() => import("../components/qr/QrKitModal").then((m) => ({ default: m.QrKitModal })))

/** T1, T01, OD02: a bare number is shown as a table number */

export function AdminTablesPage() {
  const tables = useAdminStore((s) => s.tables)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const updateTableStatus = useAdminStore((s) => s.updateTableStatus)
  const addTable = useAdminStore((s) => s.addTable)
  const deleteTable = useAdminStore((s) => s.deleteTable)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)

  const [filterStatus, setFilterStatus] = useState<TableStatus | "all">("all")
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
  const [openId, setOpenId] = useState<string | null>(null)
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
    toast.success(msg)
  }

  const handleStatusChange = async (tableId: string, tableNumber: string, status: TableStatus) => {
    // Kitchen and bill states follow the table's orders; by hand a table can only be held (occupied) or freed. Say so, not "updated".
    const table = tables.find((t) => t.id === tableId)
    const hasOpenOrder = activeOrders.some((o) => isSameTableNumber(o.tableNumber, table?.tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED")
    if (hasOpenOrder) {
      toast.info(`Table ${tableNumber} has an open order, so its status follows that order. Mark the order paid or cancel it to free the table.`)
      return
    }
    if (status === "PREPPING" || status === "SERVED") {
      toast.info(`Table ${tableNumber} has no open order. Choose Seated to hold it for guests who are seated.`)
      return
    }
    await updateTableStatus(tableId, status)
    showNotification(status === "VACANT" ? `Table ${tableNumber} is free` : `Table ${tableNumber} is held for seated guests`)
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
      showNotification(`Table ${created.tableNumber} added`)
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

  const openOrdersOf = (tableNumber: string) => activeOrders.filter((o) => isSameTableNumber(o.tableNumber, tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED")
  const open = effectiveTables.find((t) => t.id === openId)
  const openOrders = open ? openOrdersOf(open.tableNumber) : []

  return (
    <PageShell>
      <PageHeader
        title="Floor"
        sub={tableLimit > 0 && (
          <span>
            {tablesLoadFailed ? "–" : tables.length} of {tableLimit} tables in your plan
            {atTableLimit && !canOverride && <>. <a href="/admin/subscription" className="font-semibold text-leaf underline underline-offset-2">Get more tables</a></>}
          </span>
        )}
        actions={
          <>
            <Button variant="ghost" size="icon" onClick={handleRefresh} disabled={isRefreshing} aria-label="Refresh" title="Refresh">
              <RefreshCw className={cn("h-5 w-5", isRefreshing && "animate-spin")} />
            </Button>
            <Button variant="secondary" onClick={() => setBatchPrintOpen(true)}><Printer className="h-[18px] w-[18px]" /> Print QR cards</Button>
            {canEditFloor && (
              <Button onClick={handleOpenAddModal} disabled={atTableLimit && !canOverride} title={atTableLimit && !canOverride ? "Your plan's table limit is reached. Upgrade to add more." : undefined}>
                <Plus className="h-[18px] w-[18px]" /> Add table
              </Button>
            )}
          </>
        }
      />

      <div className="flex-1 space-y-4 p-4 sm:px-6">
        <FilterChips
          label="Show tables"
          value={filterStatus}
          onChange={setFilterStatus}
          chips={(["all", "VACANT", "OCCUPIED", "PREPPING", "SERVED"] as const).map((v) => ({ value: v, label: v === "all" ? "All" : TABLE_STATUS[v].label, count: tablesLoadFailed ? "–" : counts[v] }))}
        />

        {oldCards && (
          <Banner
            tone="care"
            icon={QrCode}
            data-testid="old-cards"
            title="Print new QR cards for your tables"
            actions={
              <>
                <Button onClick={() => setBatchPrintOpen(true)}>Print QR cards</Button>
                <Button variant="ghost" onClick={() => void confirmNewCards()}>New cards are placed</Button>
              </>
            }
          >
            Each table now has its own secure code, so nobody can order for another table by editing the link. Your old cards still open the menu but can’t take table orders.
          </Banner>
        )}

        {/* The floor: each tile says whose turn it is. Tap one for its order, QR card and everything else. */}
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] sm:gap-3">
          {filtered.map((table) => {
            return (
              <li key={table.id}>
                <TableTile tableNumber={table.tableNumber} status={table.status} orders={openOrdersOf(table.tableNumber)} onOpen={() => setOpenId(table.id)} />
              </li>
            )
          })}
        </ul>

        {filtered.length === 0 && (
          <EmptyState
            tone={tablesLoadFailed ? "care" : "quiet"}
            icon={tablesLoadFailed ? undefined : LayoutGrid}
            title={tablesLoadFailed ? "Your tables could not be loaded" : tables.length === 0 ? "No tables yet" : "No table is in this state right now"}
            action={
              tablesLoadFailed ? <Button onClick={handleRefresh} disabled={isRefreshing}>Try again</Button>
              : tables.length === 0 ? canEditFloor && <Button onClick={handleOpenAddModal}><Plus className="h-[18px] w-[18px]" /> Add your first table</Button>
              : <Button variant="secondary" onClick={() => setFilterStatus("all")}>Show all tables</Button>
            }
          >
            {tablesLoadFailed ? "Nothing has been deleted. Check your connection, then try again." : tables.length === 0 ? "Each table gets its own QR card for guests to order with." : null}
          </EmptyState>
        )}
      </div>

      {/* One table: its order, and what can be done with it */}
      <Dialog open={Boolean(open)} onOpenChange={(v) => { if (!v) setOpenId(null) }}>
        {open && (
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-[28px] leading-9">{nameOf(open.tableNumber)}</DialogTitle>
              <DialogDescription>{placeOf(open.tableNumber)} table</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <KnownStatus of={TABLE_STATUS} status={open.status} />
              {openOrders.map((o) => (
                <div key={o.id} className="space-y-2 rounded-[20px] bg-surface-mid p-4">
                  <p className="flex items-baseline justify-between gap-3 text-[17px] font-semibold"><span className="tabular-nums">#{o.id.slice(-3).toUpperCase()}</span><span className="tabular-nums">{inr(o.totalAmount)}</span></p>
                  <p className="text-[15px] leading-[22px] text-ink-2">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                  <div className="flex flex-wrap gap-1.5"><KnownStatus of={ORDER_STATUS} status={o.orderStatus} /><KnownStatus of={PAYMENT_STATUS} status={o.paymentStatus} /></div>
                </div>
              ))}
              {openOrders.length === 0 && (
                <Button size="lg" className="w-full" onClick={() => { void handleStatusChange(open.id, nameOf(open.tableNumber), open.status === "VACANT" ? "OCCUPIED" : "VACANT"); setOpenId(null) }}>
                  {open.status === "VACANT" ? "Guests are seated" : "Free this table"}
                </Button>
              )}
              <div className="-mx-2 flex flex-col items-stretch">
                <Button variant="ghost" className="justify-start px-3" onClick={() => { setOpenId(null); setSelectedQrTable(open.tableNumber) }}><QrCode className="h-5 w-5" /> QR card: see, download, print</Button>
                {canEditFloor && open.qrToken && (
                  <Button variant="ghost" className="justify-start px-3" title="Use this if the card was lost, or someone is ordering with a photo of it" disabled={renewingId === open.id} onClick={() => { setOpenId(null); void handleRenewQr(open.id, open.tableNumber) }}>
                    {renewingId === open.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCcwKey className="h-5 w-5" />} Card lost or copied? Make a new code
                  </Button>
                )}
                {canEditFloor && (
                  <Button variant="ghost" className="justify-start px-3 text-kokum" disabled={deletingId === open.id} onClick={() => { void handleDelete(open.id, nameOf(open.tableNumber)).then(() => setOpenId(null)) }}>
                    {deletingId === open.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />} Delete table
                  </Button>
                )}
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* Add Table Dialog */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a table</DialogTitle>
            <DialogDescription>It gets its own QR card, ready to print.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmAdd} className="space-y-4">
            <div>
              <label htmlFor="new-table" className="mb-1.5 block text-[15px] font-semibold">Table name</label>
              <Input id="new-table" value={newTableNum} onChange={(e) => setNewTableNum(e.target.value.toUpperCase())} placeholder="T13, OD05, VIP1" autoFocus required aria-describedby="new-table-help" />
              <p id="new-table-help" className="mt-1.5 text-sm leading-5 text-ink-2">T for indoor tables, OD for outdoor ones.</p>
            </div>
            {addError && <Banner tone="stop" title="Table not added">{addError}</Banner>}
            {limitRefused && canOverride && (
              <Button type="button" variant="ghost" onClick={() => setOverrideOpen(true)} className="w-full" data-testid="override-open">
                Exceed plan limit (audited exception)…
              </Button>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setAddModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isAdding || !newTableNum.trim()}>{isAdding ? <><Loader2 className="h-[18px] w-[18px] animate-spin" /> Adding…</> : "Add table"}</Button>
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
    </PageShell>
  )
}

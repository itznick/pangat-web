import { useConnectionStore } from "@/lib/connection"
import { lazy, Suspense, useState, useCallback, useMemo } from "react"
import { PageHeader } from "@/components/console/PageHeader"
import { EmptyState } from "@/components/ui/empty"
import { Banner, StatusBadge } from "@/components/ui/status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Stepper } from "@/components/ui/stepper"
import { Switch } from "@/components/ui/switch"
import { DishPlate } from "@/components/food/DishPlate"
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
import { inr, billTotals, linePaise } from "@/lib/money"
import { CustomizationDrawer } from "@/features/diner/components/CustomizationDrawer"
import { ZeroStateCard } from "../components/ZeroStateCard"
import { GoLiveChecklist } from "../components/GoLiveChecklist"
const AddOutletModal = lazy(() => import("../components/AddOutletModal").then((m) => ({ default: m.AddOutletModal })))
import { CookingPot, LayoutGrid, Plus, Search, WifiOff } from "lucide-react"
import { cn, isSameTableNumber } from "@/lib/utils"
import { TableTile } from "../components/TableTile"
import { LatestFeedback } from "../components/dashboard/LatestFeedback"
import { TableDrawer } from "../components/dashboard/TableDrawer"
import { PaymentBreakdownWidget } from "../components/dashboard/PaymentBreakdownWidget"
import type { Table, Order, TableStatus, MenuItem, SelectedModifier } from "@/types/domain"

/** One number of the day. Only the one that needs someone to act has colour. */
function Stat({ title, value, sub, act }: { title: string; value: string | number; sub: string; act?: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-3xl p-4 sm:p-5", act ? "bg-haldi-soft text-on-haldi-soft" : "bg-surface-low")}>
      <p className="text-[15px] font-semibold leading-5">{title}</p>
      <p className="mt-1 break-words font-heading text-[28px] font-semibold leading-9 tabular-nums sm:text-[34px] sm:leading-[42px]">{value}</p>
      <p className={cn("text-sm leading-5", !act && "text-ink-2")}>{sub}</p>
    </div>
  )
}

// ── Quick Walk-in Dialog ───────────────────────────────────────────────────────

const pick = (on: boolean, size: string) => cn("text-[15px] font-semibold transition-[border-radius,background-color] duration-200", on ? "rounded-full bg-mist text-on-mist" : "edge rounded-[14px] hover:bg-surface-mid", size)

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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Walk-in order</DialogTitle>
          <DialogDescription>For guests who order at the counter or with you.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Dine-in or parcel (T-094) */}
          <div role="radiogroup" aria-label="Order type" className="grid grid-cols-2 gap-2">
            {([["DINE_IN", "Dine-in"], ["TAKEAWAY", "Parcel"]] as const).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={orderType === value} onClick={() => setOrderType(value)} className={pick(orderType === value, "min-h-12")}>{label}</button>
            ))}
          </div>

          {orderType === "DINE_IN" && (
            <div>
              <p className="mb-2 text-[15px] font-semibold">Table</p>
              {vacantTables.length === 0 ? (
                <p className="text-[15px] leading-[22px] text-ink-2">Every table is taken. Free one on the Floor page, or make this a parcel.</p>
              ) : (
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto p-0.5">
                  {vacantTables.map((t) => (
                    <button key={t.id} type="button" aria-pressed={selectedTable === t.id} aria-label={`Table ${t.tableNumber}`} onClick={() => setSelectedTable(t.id)} className={pick(selectedTable === t.id, "min-h-11 min-w-16 px-4 tabular-nums")}>{t.tableNumber}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="walkin-dish-search" className="mb-2 block text-[15px] font-semibold">Dishes</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
              <Input id="walkin-dish-search" type="search" value={dishSearch} onChange={(e) => setDishSearch(e.target.value)} placeholder="Search dishes" className="rounded-full pl-12" />
            </div>
            <ul className="mt-2 max-h-[300px] divide-y divide-line overflow-y-auto">
              {menuItems
                // a dish already in the order stays listed when it sells out, so it can be taken off
                .filter((m) => (m.isAvailable || qtyOf(m.id) > 0) && (!dishSearch.trim() || m.name.toLowerCase().includes(dishSearch.trim().toLowerCase())))
                .map((item) => {
                  const qty = qtyOf(item.id)
                  return (
                    <li key={item.id} className="flex items-center gap-3 py-2.5 pr-1">
                      <DishPlate name={item.name} className="h-12 w-12" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-base font-semibold leading-[22px]">{item.name}</p>
                        <p className={cn("text-sm leading-5", item.isAvailable ? "text-ink-2" : "font-semibold text-kokum")}>{item.isAvailable ? <>{inr(item.price)}{(item.modifiers || []).length > 0 && ", with choices"}</> : "Sold out, take it off"}</p>
                      </div>
                      {qty > 0 ? (
                        <Stepper value={qty} onLess={() => removeOne(item.id)} onMore={() => addOne(item)} lessLabel={`Remove one ${item.name}`} moreLabel={`Add one ${item.name}`} moreDisabled={!item.isAvailable} />
                      ) : (
                        <Button variant="secondary" size="icon" aria-label={`Add one ${item.name}`} onClick={() => addOne(item)}><Plus className="h-5 w-5" /></Button>
                      )}
                    </li>
                  )
                })}
            </ul>
          </div>

          {servicePct > 0 && (
            <label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px] leading-5">
              <input type="checkbox" checked={addService} onChange={(e) => setAddService(e.target.checked)} className="h-5 w-5 shrink-0 accent-leaf" />
              <span>Guest asked for the {servicePct}% service charge <span className="block text-ink-2">It is optional, so it is never added by itself.</span></span>
            </label>
          )}
          {error && <Banner tone="stop">{error}</Banner>}
        </div>

        <DialogFooter className="items-center">
          {itemCount > 0 && (
            <div className="mr-auto">
              <p className="font-heading text-[22px] font-semibold leading-7 tabular-nums">{inr(totals.total)}</p>
              <p className="text-sm leading-5 text-ink-2">{itemCount} item{itemCount !== 1 ? "s" : ""} in order, with {inr(totals.gst)} GST{totals.serviceCharge > 0 ? ` and ${inr(totals.serviceCharge)} service charge` : ""}</p>
            </div>
          )}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleConfirm} disabled={(orderType === "DINE_IN" && !selectedTable) || itemCount === 0 || submitting}><CookingPot className="h-[18px] w-[18px]" /> {submitting ? "Sending…" : "Send to kitchen"}</Button>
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

// ── Sold-out list ─────────────────────────────────────────────────────────────

function SoldOutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const menuItems = useAdminStore((s) => s.menuItems)
  const toggleMenuAvailability = useAdminStore((s) => s.toggleMenuAvailability)
  const [query, setQuery] = useState("")
  const shown = menuItems.filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()))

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
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sold out</DialogTitle>
          <DialogDescription>Switch a dish off when it runs out. Guests see it at once.</DialogDescription>
        </DialogHeader>
        {menuItems.length > 8 && <Input aria-label="Search dishes" type="search" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} className="mb-2" />}
        {shown.length === 0 ? (
          <p className="py-8 text-center text-base text-ink-2">{menuItems.length === 0 ? "Your menu has no dishes yet." : `No dish matches “${query}”.`}</p>
        ) : (
          <ul className="max-h-[50dvh] divide-y divide-line overflow-y-auto">
            {shown.map((item) => (
              <li key={item.id} className="flex min-h-16 items-center gap-3 py-2 pr-1">
                <DishPlate name={item.name} className={cn("h-11 w-11", !item.isAvailable && "opacity-45 grayscale")} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-base font-semibold leading-[22px]">{item.name}</p>
                  <p className={cn("text-sm leading-5", item.isAvailable ? "text-ink-2" : "font-semibold text-kokum")}>{item.isAvailable ? "On the menu" : "Sold out"}</p>
                </div>
                <Switch checked={item.isAvailable} onCheckedChange={() => handleToggle(item.id)} aria-label={`${item.name}: ${item.isAvailable ? "on the menu, switch off to mark sold out" : "sold out, switch on to sell again"}`} />
              </li>
            ))}
          </ul>
        )}
        <DialogFooter><Button variant="secondary" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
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

  const canSeeFeedback = authUser?.role === "SUPER_OWNER" || authUser?.role === "STORE_MANAGER"
  const [selectedTable, setSelectedTable] = useState<Table | null>(null)
  const [showWalkIn, setShowWalkIn] = useState(false)
  const [showSoldOut, setShowSoldOut] = useState(false)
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

  const openOrdersOf = (tableNumber: string): Order[] =>
    activeOrders.filter((o) => isSameTableNumber(o.tableNumber, tableNumber) && o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED")
  const inUse = tables.filter((t) => getTableEffectiveStatus(t) !== "VACANT").length
  const unpaid = activeOrders.filter((o) => o.paymentStatus === "PENDING" && o.orderStatus !== "CANCELLED")
  const toCollect = unpaid.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  const offline = connStatus === "offline" || connStatus === "reconnecting"
  const noNumbers = ordersLoadFailed && !todayTotals
  const isNew = !restaurant && (!outlets || outlets.length === 0)

  return (
    <div className="flex h-full flex-col overflow-auto bg-surface text-ink">
      <PageHeader
        title="Dashboard"
        sub={
          <>
            <span>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</span>
            {offline
              ? <StatusBadge tone="care" icon={WifiOff} role="status">{connStatus === "offline" ? "Offline" : "Reconnecting"}</StatusBadge>
              : <StatusBadge tone="good" role="status">Live</StatusBadge>}
          </>
        }
        actions={
          !isNew && (
            <>
              <Button variant="secondary" onClick={() => setShowSoldOut(true)}>Sold-out list</Button>
              <Button onClick={() => setShowWalkIn(true)}><Plus className="h-[18px] w-[18px]" /> Walk-in order</Button>
            </>
          )
        }
      />

      <div className="flex-1 space-y-4 p-4 sm:px-6">
        {isNew ? (
          <>
            <ZeroStateCard onAddOutlet={() => setAddOutletOpen(true)} />
            {addOutletOpen && (
              <Suspense fallback={null}>
                <AddOutletModal open onClose={() => setAddOutletOpen(false)} />
              </Suspense>
            )}
          </>
        ) : (
          <>
            {restaurant?.id && <GoLiveChecklist outletId={restaurant.id} role={authUser?.role} />}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat title="Sales today" value={noNumbers ? "–" : inr(todayTotals?.netSales ?? todaySales.totalRevenue)} sub={noNumbers ? "Today’s orders did not load" : "Paid bills, after refunds"} />
              <Stat title="Orders today" value={noNumbers ? "–" : (todayTotals?.orders ?? todaySales.totalCovers)} sub="Not counting cancelled" />
              <Stat title="Still to collect" value={ordersLoadFailed ? "–" : inr(toCollect)} sub={unpaid.length === 0 ? "Every open bill is paid" : `${unpaid.length} unpaid bill${unpaid.length === 1 ? "" : "s"}`} act={unpaid.length > 0 && !ordersLoadFailed} />
              <Stat title="Time to cook" value={todaySales.avgPrepTimeMinutes > 0 ? `${todaySales.avgPrepTimeMinutes} min` : "–"} sub={`${todaySales.activeKotCount} order${todaySales.activeKotCount === 1 ? "" : "s"} in the kitchen now`} />
            </div>

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[3fr_2fr]">
              <section className="min-w-0 rounded-3xl bg-surface-low p-5">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
                  <h2 className="font-heading text-xl font-semibold leading-[26px]">Floor now</h2>
                  {tables.length > 0 && <p className="text-[15px] leading-5 text-ink-2">{inUse} of {tables.length} tables in use</p>}
                </div>
                {tables.length === 0 ? (
                  <div aria-live="polite">
                    <EmptyState icon={LayoutGrid} tone={tablesLoadFailed ? "care" : "quiet"} title={dataLoading ? "Loading tables…" : tablesLoadFailed ? "Your tables could not be loaded" : "No tables yet"} className="py-6">
                      {dataLoading ? null : tablesLoadFailed ? "Check your connection and refresh." : "Add them on the Floor page. Each one gets its own QR card."}
                    </EmptyState>
                  </div>
                ) : (
                  <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                    {tables.map((table) => {
                      const status = getTableEffectiveStatus(table)
                      return (
                        <li key={table.id}>
                          <TableTile tableNumber={table.tableNumber} status={status} orders={openOrdersOf(table.tableNumber)} onOpen={status === "VACANT" ? undefined : () => setSelectedTable({ ...table, status })} />
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              <div className="grid min-w-0 gap-4">
                <PaymentBreakdownWidget />
                {restaurant?.slug && canSeeFeedback && <LatestFeedback restaurantSlug={restaurant.slug} />}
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
      <SoldOutDialog open={showSoldOut} onClose={() => setShowSoldOut(false)} />
      <WalkInDialog open={showWalkIn} onClose={() => setShowWalkIn(false)} />
    </div>
  )
}

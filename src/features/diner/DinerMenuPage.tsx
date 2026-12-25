import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { usePolling } from "@/hooks/usePolling"
import { keyFor, releaseKey } from "@/lib/idempotency"
import { useParams, useNavigate, useSearchParams } from "react-router"
import { Search, X, ChefHat, ArrowRight, Clock, WifiOff, QrCode } from "lucide-react"
import { DinerTopBar } from "./components/DinerTopBar"
import { CategoryNav } from "./components/CategoryNav"
import { MenuItemCard } from "./components/MenuItemCard"
import { CustomizationDrawer } from "./components/CustomizationDrawer"
import { FloatingCartPill } from "./components/FloatingCartPill"
import { CheckoutDrawer, type CheckoutRequest } from "./components/CheckoutDrawer"
import { VerifyGuestSheet } from "./components/VerifyGuestSheet"
import { clearPass, loadPass, type GuestPass } from "@/lib/guestPass"
import { toast } from "@/components/ui/toast"
import { useCartStore, useOrderTrackingStore } from "@/stores/useCartStore"
import { useKdsStore } from "@/stores/useKdsStore"
import { ApiError, api, errMsg } from "@/lib/api"
import { useBackCloses } from "@/hooks/useBackCloses"
import { LocationError, locate, type GuestLocation } from "@/lib/geolocation"
import { checksShownTotal, needsLocation } from "@/features/admin/settings/operations"
import type {
  MenuItem,
  MenuCategory,
  Restaurant,
  SelectedModifier,
} from "@/types/domain"

const DEFAULT_RESTAURANT: Restaurant = {
  id: "",
  name: "",
  slug: "",
  upiVpa: "",
  gstPercentage: 5,
  isVegOnly: false,
}

export function DinerMenuPage() {
  const { restaurantSlug = "", tableId: rawTableId } = useParams<{
    restaurantSlug: string
    tableId?: string
  }>()
  // a link such as /t/takeaway is "no table", not a table called "takeaway"
  const scannedTable = rawTableId && !/^(takeaway|delivery|parcel|none)$/i.test(rawTableId.trim()) ? rawTableId : undefined
  // The secret part of the table's QR code. The number alone can be typed by anyone, so the server ignores it without this.
  const [query] = useSearchParams()
  const tableKey = (scannedTable && query.get("k")) || undefined
  // The outlet's own name for the scanned table; null when this link does not open one (wrong or old QR code, edited address)
  const [confirmedTable, setConfirmedTable] = useState<string | null | undefined>(undefined)
  const [wrongKey, setWrongKey] = useState(false)
  const unknownTable = Boolean(scannedTable) && confirmedTable === null
  const tableId = unknownTable ? undefined : (confirmedTable ?? scannedTable)
  const navigate = useNavigate()

  const [activeCategoryId, setActiveCategoryId] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null)
  const [showCustomization, setShowCustomization] = useState(false)
  const [showCheckout, setShowCheckout] = useState(false)
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  // The server asked who is ordering: this order waits, unsent, until the guest confirms their code
  const [waiting, setWaiting] = useState<{ order: CheckoutRequest; location?: GuestLocation } | null>(null)
  const [pass, setPass] = useState<GuestPass | null>(() => loadPass(restaurantSlug))
  useOnChange(restaurantSlug, (slug) => { setPass(loadPass(slug)); setWaiting(null) })

  const closeCheckout = () => {
    setShowCheckout(false)
    setOrderError(null)
  }
  useBackCloses(showCheckout, closeCheckout)
  const leaveVerify = () => {
    setWaiting(null)
    setShowCheckout(true) // back to the order they were about to send
  }
  useBackCloses(waiting !== null, leaveVerify)
  useBackCloses(showCustomization, () => setShowCustomization(false))

  // Dynamic API state
  const [restaurant, setRestaurant] = useState<Restaurant>(DEFAULT_RESTAURANT)
  const [categories, setCategories] = useState<MenuCategory[]>([])
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const priceNoticeShown = useRef(false)
  // The guest's choice of the optional service charge (never on by default), shared by checkout and the cart pill
  const [addServiceCharge, setAddServiceCharge] = useState(false)

  // A new menu page opens at the top, not at the scroll position of the page before it
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }) }, [restaurantSlug])
  // Each restaurant has its own cart: a cart from another one is put away, not shown here or thrown out
  useLayoutEffect(() => { useCartStore.getState().openOutlet(restaurantSlug.toLowerCase()) }, [restaurantSlug])

  const outOfStockIds = useKdsStore((s) => s.outOfStockIds)
  const { dietaryFilter, addItem, toOrderItems, clearCart } = useCartStore()
  const { order: activeOrder, placeOrder } = useOrderTrackingStore()

  // Load public menu from NestJS backend API
  useOnChange(`${restaurantSlug}|${scannedTable}|${tableKey}|${reloadKey}`, () => {
    setIsLoading(true)
    setLoadFailed(false)
    setNotFound(false)
    setConfirmedTable(undefined)
  })
  useEffect(() => {
    let stale = false // a slow answer for a previous restaurant / attempt must never overwrite the current menu
    api.menu.getPublic(restaurantSlug, scannedTable, tableKey)
      .then((data) => {
        if (stale) return
        setConfirmedTable(data.tableNumber)
        setWrongKey(data.tableCheck === "WRONG_KEY")
        if (data.restaurant) {
          setRestaurant(data.restaurant)
          document.title = `${data.restaurant.name} menu | Pangat`
        }
        if (data.categories) setCategories(data.categories)
        if (data.items) {
          setMenuItems(data.items)
          // A cart saved in this browser can hold dishes that no longer exist (menu rebuilt, dish deleted)
          const removed = useCartStore.getState().pruneMissing(data.items.map((i) => i.id))
          if (removed > 0) toast.info(`${removed} item${removed === 1 ? "" : "s"} in your cart ${removed === 1 ? "is" : "are"} no longer on the menu and ${removed === 1 ? "was" : "were"} removed.`)
          // ...and a saved cart can carry old prices: show the prices the bill will use
          const repriced = useCartStore.getState().reprice(data.items)
          // (not when checkout has just said so: the notice would cover the button)
          if (repriced > 0 && !priceNoticeShown.current) toast.info("Some prices on the menu have changed. Your cart now shows the current prices.")
        }
        setIsLoading(false)
      })
      .catch((err) => {
        if (stale) return
        console.warn("API menu fetch failed:", err)
        setLoadFailed(true)
        setNotFound(err instanceof ApiError && err.status === 404)
        setIsLoading(false)
      })
    return () => {
      stale = true
    }
  }, [restaurantSlug, scannedTable, tableKey, reloadKey])

  const categoryNameMap = useMemo(() => {
    return Object.fromEntries(categories.map((c) => [c.id, c.name]))
  }, [categories])

  // Filter items based on Category, Search Query & Dietary selection
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    return menuItems.filter((item) => {
      // Category filter (only applies if not searching)
      const categoryMatch =
        q.length > 0 ||
        activeCategoryId === "all" ||
        item.categoryId === activeCategoryId

      // Dietary filter. A "Non-veg" choice saved at another outlet means nothing at a pure-veg one (its pill is hidden there)
      const effFilter = restaurant.isVegOnly && dietaryFilter === "NON_VEG" ? "ALL" : dietaryFilter
      const dietaryMatch =
        effFilter === "ALL" ||
        (effFilter === "VEG" && item.isVeg) ||
        (effFilter === "NON_VEG" && !item.isVeg)

      // Search matching (fuzzy/includes check across title, desc, category, modifiers)
      let searchMatch = true
      if (q.length > 0) {
        const catName = (categoryNameMap[item.categoryId] || "").toLowerCase()
        const modText = item.modifiers
          .map((m) => `${m.name} ${m.options.map((o) => o.name).join(" ")}`)
          .join(" ")
          .toLowerCase()

        searchMatch =
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          catName.includes(q) ||
          modText.includes(q)
      }

      return categoryMatch && dietaryMatch && searchMatch
    })
  }, [menuItems, activeCategoryId, dietaryFilter, searchQuery, categoryNameMap, restaurant.isVegOnly])

  // Group by category when "all" is active and not searching
  const groupedItems = useMemo(() => {
    if (activeCategoryId !== "all" || searchQuery.trim().length > 0) return null
    const groups: Record<string, MenuItem[]> = {}
    filteredItems.forEach((item) => {
      const catName = categoryNameMap[item.categoryId] || item.categoryId
      if (!groups[catName]) groups[catName] = []
      groups[catName].push(item)
    })
    return groups
  }, [filteredItems, activeCategoryId, searchQuery, categoryNameMap])

  // A link meant for a table that does not open it (edited address, replaced card) shows the menu and nothing more. Letting it fall back
  // to takeaway sent the kitchen takeaway orders from people sitting at a table.
  const checks = restaurant.guestChecks
  const wrongTableLink = unknownTable && Boolean(checks?.tableKey)

  // The outlet's live operating state: paused by the owner, or outside opening hours
  const ordering = restaurant.ordering
  const orderingClosed = ordering ? !ordering.accepting : false
  const prepMinutes = restaurant.operations?.avgPrepMinutes

  const handleAddItem = (item: MenuItem) => {
    if (orderingClosed || wrongTableLink) return
    if (item.modifiers.length === 0) {
      addItem({
        menuItemId: item.id,
        name: item.name,
        price: item.price,
        quantity: 1,
        selectedModifiers: [],
        notes: "",
        isVeg: item.isVeg,
      })
    } else {
      setSelectedItem(item)
      setShowCustomization(true)
    }
  }

  const handleConfirmCustomization = (
    selectedModifiers: SelectedModifier[],
    notes: string,
    quantity: number
  ) => {
    if (!selectedItem) return
    addItem({
      menuItemId: selectedItem.id,
      name: selectedItem.name,
      price: selectedItem.price,
      quantity,
      selectedModifiers,
      notes,
      isVeg: selectedItem.isVeg,
    })
    setShowCustomization(false)
    setSelectedItem(null)
  }

  const sendOrder = async (data: CheckoutRequest, guest: GuestPass | null, knownLocation?: GuestLocation) => {
    const orderItems = toOrderItems()
    const finalTableNumber =
      data.orderType === "DINE_IN" ? (data.tableNumber || tableId) : undefined
    // one key per distinct order: a retry of the same cart reuses it (server returns the original order), an edited cart gets a new one.
    // Prices are left out: the server sets them, and a cart repriced after a lost answer is still the same order.
    const idemScope = `order:${restaurantSlug}`
    const { expectedTotal, ...request } = data
    const items = orderItems.map((i) => [i.menuItemId, i.quantity, i.notes, i.selectedModifiers.map((m) => [m.modifierId, m.name])])
    const idempotencyKey = keyFor(idemScope, { data: request, items, finalTableNumber }, { persist: true })

    setIsSubmittingOrder(true)
    setOrderError(null)

    try {
      // 1. Submit order to NestJS backend API
      const readLocation = async () => {
        setIsLocating(true)
        try { return await locate() } finally { setIsLocating(false) }
      }
      const send = (location?: GuestLocation) => api.orders.create(
        {
          restaurantSlug,
          orderType: data.orderType,
          tableNumber: finalTableNumber,
          customerName: data.customerName,
          customerPhone: data.mobile,
          deliveryAddress: data.deliveryAddress,
          deliveryInstructions: data.deliveryInstructions,
          consentAccepted: data.consentAccepted,
          paymentMethod: data.paymentMethod,
          addServiceCharge: data.addServiceCharge === true ? true : undefined,
          location,
          expectedTotal: checksShownTotal(restaurant.operations) ? expectedTotal : undefined,
          // an older API refuses fields it does not know
          tableKey: checks?.tableKey && data.orderType === "DINE_IN" ? tableKey : undefined,
          verificationToken: checks ? guest?.token : undefined,
          items: orderItems,
        },
        idempotencyKey,
        { asGuest: true },
      )
      // An outlet that only takes orders on the premises needs the guest's position. It is not part of the idempotency key: a retry
      // from a slightly different reading is still the same order.
      let location = knownLocation ?? (needsLocation(restaurant.operations, data.orderType) ? await readLocation() : undefined)
      const placedOrder = await send(location).catch(async (err) => {
        // the owner switched the check on after this menu was loaded
        if (location || !(err instanceof ApiError) || err.code !== "LOCATION_REQUIRED") throw err
        location = await readLocation()
        return send(location)
      }).catch((err) => {
        if (!(err instanceof ApiError) || err.code !== "VERIFICATION_REQUIRED") throw err
        // The order itself is fine; the server only wants to know who is ordering (first order here, or the last check has expired)
        if (guest) {
          clearPass(restaurantSlug)
          setPass(null)
        }
        return { needsGuest: location }
      })
      if ("needsGuest" in placedOrder) {
        setShowCheckout(false)
        setWaiting({ order: data, location: placedOrder.needsGuest })
        return
      }

      releaseKey(idemScope)
      // 2. Set in diner tracking store (persisted to localStorage)
      placeOrder({ ...placedOrder, restaurantSlug, tableKey: placedOrder.tableNumber ? tableKey : undefined })

      // 3. Reset cart & navigate to live order tracking with token
      clearCart()
      setAddServiceCharge(false)
      setShowCheckout(false)
      setWaiting(null)
      navigate(`/r/${restaurantSlug}/order/${placedOrder.id}?token=${placedOrder.trackingToken || ""}`)
    } catch (err) {
      setWaiting(null)
      setShowCheckout(true) // the guest may have closed the sheet while waiting: they must see that the order did not go through
      if (err instanceof LocationError) {
        setOrderError(err.message) // nothing was sent, and nothing on the menu changed
        return
      }
      console.error("Order placement to backend failed:", err)
      const formattedMsg = errMsg(err, "We couldn’t send your order. Check your internet connection and try again.")
      setOrderError(formattedMsg)
      priceNoticeShown.current = err instanceof ApiError && err.code === "PRICE_CHANGED"
      // most refusals mean the menu or the outlet's rules changed under the guest (dish sold out, ordering paused): show the current state
      setReloadKey((k) => k + 1)
    } finally {
      setIsSubmittingOrder(false)
    }
  }

  // Active in-flight order tracker banner
  const hasInFlightOrder =
    activeOrder &&
    (!activeOrder.restaurantSlug || activeOrder.restaurantSlug === restaurantSlug) &&
    (!tableId || !activeOrder.tableNumber || activeOrder.tableNumber.toLowerCase() === tableId.toLowerCase()) &&
    activeOrder.orderStatus !== "COMPLETED" &&
    activeOrder.orderStatus !== "CANCELLED"

  // The tracker follows the order only while it is open: keep the banner true here too, so an order that was served, cancelled or
  // removed since does not read "in progress" for ever
  usePolling(() => {
    if (!hasInFlightOrder) return
    const forget = () => useOrderTrackingStore.setState((s) => (s.order?.id === activeOrder.id ? { order: null } : s))
    api.orders.get(activeOrder.trackingToken || activeOrder.id, activeOrder.trackingToken).then(
      (fresh) => useOrderTrackingStore.setState((s) => (s.order?.id === fresh.id ? { order: { ...s.order, orderStatus: fresh.orderStatus, paymentStatus: fresh.paymentStatus } } : s)),
      (err) => { if (err instanceof ApiError && err.status === 404) forget() },
    )
  }, hasInFlightOrder ? 20_000 : null, { immediate: true })

  return (
    <div className="min-h-dvh bg-[#050506]">
      <div className="max-w-md mx-auto relative min-h-dvh bg-zinc-950 sm:border-x sm:border-white/[0.06]">
        <DinerTopBar
          cafeName={restaurant.name || (isLoading ? "Loading…" : notFound ? "Restaurant not found" : "Menu")}
          tableId={notFound || unknownTable ? "" : (tableId ?? "Takeaway")}
          unavailable={loadFailed && menuItems.length === 0}
          vegOnly={Boolean(restaurant.isVegOnly)}
          closed={orderingClosed}
        />

        {unknownTable && (
          <div role="status" className="mx-4 mt-3 flex items-start gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-3.5">
            <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-200">{wrongKey ? `This link can’t order for table ${scannedTable}` : `We don’t have a table “${scannedTable}”`}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-zinc-400">
                {checks?.tableKey
                  ? "You can look through the menu. To order, scan the QR code on your table, or ask a staff member to take your order."
                  : "You can still order. Choose dine-in at checkout and enter the number shown on your table, or ask a staff member."}
              </p>
            </div>
          </div>
        )}

        {orderingClosed ? (
          <div role="status" className="mx-4 mt-3 flex items-start gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-3.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-300/15 text-amber-200">
              <Clock className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-200">{ordering?.reason === "closed" ? "We’re closed right now" : "Ordering is paused"}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-zinc-400">{ordering?.message}</p>
            </div>
          </div>
        ) : (
          prepMinutes ? <p className="mx-4 mt-3 flex items-center gap-1.5 text-xs text-zinc-500"><Clock className="h-3.5 w-3.5" /> Usually ready in about {prepMinutes} min</p> : null
        )}

        {/* In-flight Active Order Reminder Banner (Session Persistence) */}
        {hasInFlightOrder && (
          <div className="mx-4 mt-3 p-3 rounded-xl bg-gradient-to-r from-emerald-950/80 to-zinc-900 border border-emerald-500/40 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
                <ChefHat className="h-4 w-4 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-100">
                  Active Order #{activeOrder.id.slice(-3).toUpperCase()} in progress
                </p>
                <p className="text-[11px] text-emerald-400 capitalize">
                  Status: {activeOrder.orderStatus.toLowerCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/r/${restaurantSlug}/order/${activeOrder.id}${activeOrder.trackingToken ? `?token=${activeOrder.trackingToken}` : ""}`)}
              className="flex min-h-10 shrink-0 items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <span>Track</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}

        {categories.length > 0 && (
          <CategoryNav
            categories={categories}
            activeId={activeCategoryId}
            onChange={(id) => {
              setActiveCategoryId(id)
              if (searchQuery) setSearchQuery("")
            }}
          />
        )}

        {/* Instant In-Menu Search Bar */}
        <div className="px-4 pt-3 pb-1">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 h-4 w-4 text-zinc-500 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes…"
              aria-label="Search dishes"
              enterKeyHint="search"
              className="w-full h-11 pl-10 pr-9 rounded-xl bg-zinc-900/90 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/40 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {searchQuery && (
            <div className="flex items-center justify-between text-xs text-zinc-400 px-1 pt-2">
              <span>Found {filteredItems.length} {filteredItems.length === 1 ? "dish" : "dishes"} for "{searchQuery}"</span>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="min-h-9 px-1 text-emerald-400 hover:underline font-medium"
              >
                Clear search
              </button>
            </div>
          )}
        </div>

        {/* Menu list */}
        <div className="px-4 py-3 pb-32 space-y-4">
          {isLoading && menuItems.length === 0 ? (
            // T-050: dish-shaped placeholders while the menu loads, so the page looks ready at once
            <div className="space-y-3" role="status" aria-label="Loading the menu">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex gap-3 rounded-2xl border border-white/[0.06] bg-zinc-900/60 p-3 animate-pulse">
                  <div className="h-16 w-16 shrink-0 rounded-xl bg-zinc-800" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3.5 w-2/3 rounded bg-zinc-800" />
                    <div className="h-3 w-full rounded bg-zinc-800/70" />
                    <div className="h-3 w-1/4 rounded bg-zinc-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : activeCategoryId === "all" && !searchQuery && groupedItems ? (
            Object.entries(groupedItems).map(([category, items]) => (
              <section key={category}>
                <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-3 px-0.5">
                  {category}
                </h2>
                <div className="space-y-3">
                  {items.map((item) => (
                    <MenuItemCard
                      key={item.id}
                      item={item}
                      isOutOfStock={outOfStockIds.has(item.id)}
                      orderingClosed={orderingClosed}
                      browseOnly={wrongTableLink}
                      onAdd={handleAddItem}
                    />
                  ))}
                </div>
              </section>
            ))
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => (
                <MenuItemCard
                  key={item.id}
                  item={item}
                  isOutOfStock={outOfStockIds.has(item.id)}
                  orderingClosed={orderingClosed}
                  browseOnly={wrongTableLink}
                  onAdd={handleAddItem}
                />
              ))}
            </div>
          )}

          {!isLoading && notFound && menuItems.length === 0 && (
            <div role="alert" className="py-16 text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-400">
                <QrCode className="h-5 w-5" />
              </span>
              <p className="font-semibold text-zinc-200">This menu link doesn’t match a restaurant</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-zinc-500">Scan the QR code on your table again, or ask a staff member for the right link.</p>
            </div>
          )}

          {!isLoading && loadFailed && !notFound && menuItems.length === 0 && (
            <div role="alert" className="py-16 text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-400">
                <WifiOff className="h-5 w-5" />
              </span>
              <p className="font-semibold text-zinc-200">We couldn’t load the menu</p>
              <p className="mt-1 text-sm text-zinc-500">Check your internet connection and try again.</p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="mt-4 min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                Try again
              </button>
            </div>
          )}

          {!isLoading && !(loadFailed && menuItems.length === 0) && filteredItems.length === 0 && (
            <div className="text-center py-16">
              <p className="text-4xl mb-3">🍽️</p>
              <p className="text-zinc-300 font-semibold">No dishes found</p>
              <p className="text-zinc-500 text-sm mt-1">
                {searchQuery
                  ? `No matches for "${searchQuery}". Try a different keyword.`
                  : "Try adjusting your category or veg/non-veg filter."}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mt-3 min-h-10 px-3.5 py-1.5 rounded-lg bg-zinc-800 text-xs font-semibold text-emerald-400 border border-zinc-700 hover:bg-zinc-700 transition-colors"
                >
                  Clear Search
                </button>
              )}
            </div>
          )}
        </div>

        {/* Customization Drawer */}
        <CustomizationDrawer
          item={selectedItem}
          open={showCustomization}
          onClose={() => setShowCustomization(false)}
          onConfirm={handleConfirmCustomization}
        />

        {/* Checkout Drawer */}
        <CheckoutDrawer
          open={showCheckout}
          onClose={closeCheckout}
          tableId={tableId}
          isSubmitting={isSubmittingOrder}
          isLocating={isLocating}
          errorMessage={orderError}
          operations={restaurant.operations}
          gstPercentage={restaurant.gstPercentage}
          serviceChargePercentage={restaurant.serviceChargePercentage}
          addServiceCharge={addServiceCharge}
          onAddServiceChargeChange={setAddServiceCharge}
          orderingClosed={orderingClosed}
          needsTableQr={Boolean(checks?.tableKey)}
          wrongTableLink={wrongTableLink}
          verifiesGuest={Boolean(checks?.verify)}
          guest={checks?.verify ? pass : null}
          onForgetGuest={() => {
            clearPass(restaurantSlug)
            setPass(null)
          }}
          onProceedToPay={(data) => void sendOrder(data, pass)}
        />

        {/* Who is ordering? Opens after "Place order"; the order goes out once the code is right */}
        <VerifyGuestSheet
          open={waiting !== null}
          onClose={leaveVerify}
          restaurantSlug={restaurantSlug}
          restaurantName={restaurant.name}
          consentGiven={waiting?.order.consentAccepted === true}
          placing={isSubmittingOrder}
          onVerified={(p) => {
            setPass(p)
            if (waiting) void sendOrder(waiting.order, p, waiting.location)
          }}
        />

        {/* Floating Cart Pill */}
        {!showCheckout && !showCustomization && !waiting && !wrongTableLink && <FloatingCartPill gstPercentage={restaurant.gstPercentage} serviceChargePercentage={addServiceCharge ? restaurant.serviceChargePercentage : 0} onViewOrder={() => {
          setOrderError(null)
          setShowCheckout(true)
        }} />}
      </div>
    </div>
  )
}

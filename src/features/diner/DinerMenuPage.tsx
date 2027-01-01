import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { usePolling } from "@/hooks/usePolling"
import { keyFor, releaseKey } from "@/lib/idempotency"
import { useParams, useNavigate, useSearchParams } from "react-router"
import { Search, X, ArrowRight, Moon, WifiOff, QrCode } from "lucide-react"
import { Banner, ORDER_STATUS } from "@/components/ui/status"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty"
import { VegMark } from "@/components/food/VegMark"
import { cn } from "@/lib/utils"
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

const DISHES = "grid grid-cols-1 gap-3 md:grid-cols-2"
const IN_FLIGHT: Record<string, string> = { RECEIVED: "is with the kitchen", PREPARING: "is being cooked", READY: "is ready", DISPATCHED: "is on its way", SERVED: "has been served" }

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
  const { dietaryFilter, setDietaryFilter, addItem, toOrderItems, clearCart } = useCartStore()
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

  const dishCard = (item: MenuItem) => (
    <MenuItemCard key={item.id} item={item} isOutOfStock={outOfStockIds.has(item.id)} orderingClosed={orderingClosed} browseOnly={wrongTableLink} onAdd={handleAddItem} />
  )

  return (
    <div className="min-h-dvh bg-surface">
      <div className="relative mx-auto min-h-dvh max-w-lg md:max-w-4xl">
        <DinerTopBar
          cafeName={restaurant.name || (isLoading ? "Opening the menu…" : notFound ? "Restaurant not found" : "Menu")}
          tableId={notFound || unknownTable ? "" : (tableId ?? "Takeaway")}
          prepMinutes={orderingClosed ? null : prepMinutes}
          unavailable={isLoading || (menuItems.length === 0 && (loadFailed || notFound))}
          closed={orderingClosed}
          paused={ordering?.reason !== "closed"}
        />

        <div className="space-y-3 px-4 pt-3 empty:hidden">
          {unknownTable && (
            <Banner tone="care" icon={QrCode} title={wrongKey ? `This link can’t order for table ${scannedTable}` : `We don’t have a table “${scannedTable}”`}>
              {checks?.tableKey
                ? "You can look through the menu. To order, scan the QR code on your table, or ask a staff member to take your order."
                : "You can still order. Choose dine-in at checkout and enter the number shown on your table, or ask a staff member."}
            </Banner>
          )}
          {orderingClosed && (
            <Banner tone={ordering?.reason === "closed" ? "quiet" : "care"} icon={ordering?.reason === "closed" ? Moon : undefined} title={ordering?.reason === "closed" ? "We’re closed right now" : "Ordering is paused"}>
              {ordering?.message}
            </Banner>
          )}
          {/* An order already on its way (kept on this phone) */}
          {hasInFlightOrder && (
            <Banner
              tone={ORDER_STATUS[activeOrder.orderStatus]?.tone === "good" ? "good" : "hand"}
              icon={ORDER_STATUS[activeOrder.orderStatus]?.icon}
              title={`Your order ${activeOrder.id.slice(-3).toUpperCase()} ${IN_FLIGHT[activeOrder.orderStatus] ?? "is with the kitchen"}`}
              actions={
                <Button type="button" variant="secondary" size="sm" className="min-h-11 bg-surface-low text-ink" onClick={() => navigate(`/r/${restaurantSlug}/order/${activeOrder.id}${activeOrder.trackingToken ? `?token=${activeOrder.trackingToken}` : ""}`)}>
                  See my order
                  <ArrowRight className="h-4 w-4" />
                </Button>
              }
            />
          )}
        </div>

        {/* Search, and the veg filter next to it */}
        {!(menuItems.length === 0 && !isLoading) && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-1 pt-3">
            <div className="relative min-w-0 flex-1 basis-44">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes…"
                aria-label="Search dishes"
                enterKeyHint="search"
                className="h-12 w-full rounded-[14px] pl-12 pr-12 text-base text-ink placeholder:text-ink-2"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search" className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-ink-2 hover:bg-surface-mid">
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Show only">
              {(restaurant.isVegOnly ? [["VEG", "Veg"]] as const : [["VEG", "Veg"], ["NON_VEG", "Non-veg"]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={dietaryFilter === value}
                  onClick={() => setDietaryFilter(dietaryFilter === value ? "ALL" : value)}
                  className={cn(
                    "inline-flex min-h-12 min-w-12 items-center justify-center gap-2 text-[15px] sm:px-3.5 font-semibold transition-[border-radius,background-color] duration-200",
                    dietaryFilter === value ? "rounded-full bg-mist text-on-mist" : "rounded-[14px] text-ink ring-1 ring-inset ring-line hover:bg-surface-mid",
                  )}
                >
                  <span aria-hidden className="contents"><VegMark veg={value === "VEG"} className="h-5 w-5 sm:h-4 sm:w-4" /></span>
                  <span className="max-sm:sr-only">{label}</span>
                </button>
              ))}
            </div>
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

        {/* Menu list */}
        <div className="space-y-6 px-4 pb-32 pt-2">
          {searchQuery && filteredItems.length > 0 && (
            <p role="status" className="text-[15px] text-ink-2">{filteredItems.length} {filteredItems.length === 1 ? "dish" : "dishes"} for “{searchQuery}”</p>
          )}
          {isLoading && menuItems.length === 0 ? (
            // T-050: dish-shaped placeholders while the menu loads, so the page looks ready at once
            <div className={DISHES} role="status" aria-label="Loading the menu">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex animate-pulse gap-3.5 rounded-3xl bg-surface-low p-3.5">
                  <div className="h-[72px] w-[72px] shrink-0 rounded-full bg-surface-high" />
                  <div className="flex-1 space-y-2.5 py-1">
                    <div className="h-4 w-2/3 rounded-md bg-surface-high" />
                    <div className="h-3.5 w-full rounded-md bg-surface-mid" />
                    <div className="h-4 w-1/4 rounded-md bg-surface-high" />
                  </div>
                </div>
              ))}
            </div>
          ) : activeCategoryId === "all" && !searchQuery && groupedItems ? (
            Object.entries(groupedItems).map(([category, items]) => (
              <section key={category}>
                <h2 className="mb-2.5 break-words font-heading text-xl font-semibold leading-[26px] text-ink">{category}</h2>
                <div className={DISHES}>{items.map(dishCard)}</div>
              </section>
            ))
          ) : (
            <div className={DISHES}>{filteredItems.map(dishCard)}</div>
          )}

          {!isLoading && notFound && menuItems.length === 0 && (
            <EmptyState role="alert" tone="stop" icon={QrCode} title="This menu link doesn’t match a restaurant">
              Scan the QR code on your table again, or ask a staff member for the right link.
            </EmptyState>
          )}

          {!isLoading && loadFailed && !notFound && menuItems.length === 0 && (
            <EmptyState role="alert" tone="stop" icon={WifiOff} title="We couldn’t load the menu" action={<Button type="button" size="lg" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>}>
              Check your internet connection and try again. Staff can also take your order.
            </EmptyState>
          )}

          {!isLoading && !((loadFailed || notFound) && menuItems.length === 0) && filteredItems.length === 0 && (
            <EmptyState
              icon={Search}
              title={searchQuery ? `No dishes found for “${searchQuery}”` : "No dishes found"}
              action={(searchQuery || activeCategoryId !== "all" || dietaryFilter !== "ALL") && (
                <Button type="button" variant="secondary" onClick={() => { setSearchQuery(""); setActiveCategoryId("all"); setDietaryFilter("ALL") }}>Show full menu</Button>
              )}
            >
              {searchQuery ? "Try another word, or look at the full menu." : menuItems.length ? "Nothing here matches your filter." : "The restaurant has not added any dishes yet."}
            </EmptyState>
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

// ─────────────────────────────────────────────────────────────────────────────
// useAdminStore – Owner / Manager ERP state connected to Pangat API
// Real-time table states, menu manager, orders ledger, and sales summary.
// ─────────────────────────────────────────────────────────────────────────────

import { canReadReports } from '@/lib/orderStage'
import { useConnectionStore } from '@/lib/connection'
import { isStaleEvent, mergeOrderList } from '@/lib/kdsMerge'
import { create } from 'zustand'
import type {
  Modifier,
  Restaurant,
  Table,
  TableStatus,
  MenuItem,
  MenuCategory,
  Order,
  OrderQueryParams,
  OrderStatus,
  PaymentStatus,
} from '@/types/domain'
import { api } from '@/lib/api'
import { getSocket, joinAdminRoom } from '@/lib/socket'
import { toast } from '@/components/ui/toast'
import { elapsedMs, parseTime, startOfIstDay } from '@/lib/time'
import { errMsg } from '@/lib/api'
import { playKitchenChime } from '@/lib/sound'

import { useAuthStore } from './useAuthStore'
import { isSameTableNumber } from '@/lib/utils'

export interface SalesSummary {
  totalRevenue: number
  totalCovers: number
  avgPrepTimeMinutes: number
  activeKotCount: number
}

/**
 * An optimistic change the server refused (permission, plan limit, network): tell the user why and reload the
 * real state so the screen never shows something that was not saved.
 */
function undoFailed(err: unknown, what: string) {
  toast.error(errMsg(err, `Could not ${what}. Please try again.`))
  const slug = useAuthStore.getState().currentOutlet?.slug
  if (slug) void useAdminStore.getState().fetchDashboardData(slug)
}

/**
 * The console's orders, read the same way on load and after a reconnect: every order still open, however old (an unpaid tab from last
 * night stays on the table map), plus the last few days for the Orders page (T-087). Reading only the recent page after a reconnect
 * made older open tabs disappear and showed their tables as free. Today's totals come from the reports summary, not from this list.
 */
async function readOrders(slug: string, onError?: () => Order[]): Promise<Order[]> {
  const read = (params: OrderQueryParams) => {
    const p = api.orders.list(slug, { ...params, limit: 100 }).then((r) => (Array.isArray(r) ? r : []))
    return onError ? p.catch(onError) : p
  }
  const [open, recent] = await Promise.all([read({ status: 'OPEN' }), read({ startDate: new Date(Date.now() - 3 * 86_400_000).toISOString() })])
  const byId = new Map<string, Order>()
  for (const o of [...recent, ...open]) byId.set(o.id, o)
  return [...byId.values()].sort((a, b) => (parseTime(b.createdAt) ?? 0) - (parseTime(a.createdAt) ?? 0))
}

const DEFAULT_RESTAURANT: Restaurant = {
  id: '',
  name: '',
  slug: '',
  upiVpa: '',
  gstPercentage: 5,
  isVegOnly: false,
}

const DEFAULT_SALES: SalesSummary = {
  totalRevenue: 0,
  totalCovers: 0,
  avgPrepTimeMinutes: 0,
  activeKotCount: 0,
}

/**
 * Today's numbers (India time), from the orders passed in:
 *  - revenue / covers only count orders placed today and exclude cancelled ones,
 *  - "prep time" is how long the kitchen took (preparing -> ready) for orders finished today,
 *    not the age of every order ever placed.
 */
function computeSalesSummary(orders: Order[]): SalesSummary {
  const dayStart = startOfIstDay().getTime()
  const today = orders.filter((o) => (parseTime(o.createdAt) ?? 0) >= dayStart && o.orderStatus !== 'CANCELLED')
  const paidOrders = today.filter((o) => o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED')
  const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0) - Number(o.refundAmount || 0), 0)
  const totalCovers = today.length
  const activeKotCount = orders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED').length

  const kitchenMins = today
    .map((o) => {
      const ms = elapsedMs(o.preparingAt ?? o.createdAt, o.readyAt)
      return o.readyAt && ms !== null ? ms / 60_000 : null
    })
    .filter((m): m is number => m !== null)
  const avgPrepTimeMinutes = kitchenMins.length ? Math.max(1, Math.round(kitchenMins.reduce((a, b) => a + b, 0) / kitchenMins.length)) : 0

  return {
    totalRevenue,
    totalCovers,
    avgPrepTimeMinutes,
    activeKotCount,
  }
}

interface AdminStore {
  restaurant: Restaurant
  tables: Table[]
  menuItems: MenuItem[]
  categories: MenuCategory[]
  activeOrders: Order[]
  todaySales: SalesSummary
  /** Today's paid sales after refunds and today's order count, read from the reports summary so every order counts (T-087). null = not available (role or network); the list is used instead. */
  todayTotals: { netSales: number; orders: number } | null
  /** The orders could not be loaded: the dashboard says so instead of showing ₹0 (T-087) */
  ordersLoadFailed: boolean
  /** The tables / the menu could not be read and there is nothing on screen: say that, never "you have none, add one" */
  tablesLoadFailed: boolean
  menuLoadFailed: boolean
  refreshTodayTotals: (slug?: string) => Promise<void>
  isLoading: boolean
  error: string | null

  // ── Async Data Load ────────────────────────────────────────────────────────
  fetchDashboardData: (slug?: string) => Promise<void>
  /** Re-read open orders after a connection gap. A failed read keeps what is on screen and is reported through the connection state. */
  resyncOrders: (slug?: string) => Promise<void>
  initSocketSync: (slug?: string) => void

  // ── Table floor management ─────────────────────────────────────────────────
  updateTableStatus: (tableId: string, status: TableStatus) => Promise<void>
  addTable: (tableNumber: string, limitOverrideReason?: string) => Promise<Table>
  deleteTable: (tableId: string) => Promise<void>

  // ── Menu management ────────────────────────────────────────────────────────
  toggleMenuAvailability: (menuItemId: string) => Promise<void>
  updateMenuPrice: (menuItemId: string, price: number) => Promise<void>
  addMenuItem: (item: MenuItem) => Promise<void>
  updateMenuItem: (item: MenuItem) => Promise<void>
  addCategory: (name: string) => Promise<MenuCategory>
  deleteCategory: (id: string) => Promise<void>
  deleteMenuItem: (id: string) => Promise<void>
  renameCategory: (id: string, name: string) => Promise<void>

  // ── Settings management ────────────────────────────────────────────────────
  updateSettings: (settings: Partial<Restaurant>, slug?: string) => Promise<void>

  // ── Order / settlement actions ─────────────────────────────────────────────
  addOrder: (order: Order) => void
  settleOrder: (orderId: string, paymentStatus: PaymentStatus) => Promise<void>
  archiveOrder: (orderId: string) => Promise<void>
  cancelOrder: (orderId: string, reason: string) => Promise<void>
  editOrderItems: (orderId: string, items: EditOrderItems) => Promise<void>
  /** Add or remove the optional service charge on an unpaid bill, at the guest's request; the server re-prices it */
  setServiceCharge: (orderId: string, include: boolean) => Promise<void>
  processRefund: (orderId: string, refundData: RefundRequest) => Promise<void>

  // ── Outlet switching ───────────────────────────────────────────────────────
  setRestaurantName: (name: string) => void

  // ── Selectors ──────────────────────────────────────────────────────────────
  tableByNumber: (tableNumber: string) => Table | undefined
  categoryNameMap: Record<string, string>
}

type EditOrderItems = Parameters<typeof api.orders.editItems>[1]['items']
type RefundRequest = Parameters<typeof api.orders.processRefund>[1]

let socketListening = false

function syncTablesWithOrders(tables: Table[], orders: Order[]): Table[] {
  return tables.map((t) => {
    const openOrders = orders.filter((o) => isSameTableNumber(o.tableNumber, t.tableNumber) && o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
    if (openOrders.length > 0) {
      const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
      if (hasCooking) return { ...t, status: 'PREPPING' as TableStatus }
      const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
      return { ...t, status: (hasUnpaid ? 'OCCUPIED' : 'SERVED') as TableStatus }
    }
    if (t.status === 'PREPPING') return { ...t, status: 'VACANT' as TableStatus }
    return t
  })
}
let adminResync: { slug: string; done: Promise<void> } | null = null
/** The outlet the console is showing or loading: an answer for any other outlet (the owner switched meanwhile) is dropped */
let shownSlug: string | null = null
/** When each order last arrived over the socket: a list whose read began before that must not remove it */
const arrivedAt: Record<string, number> = {}

/** One socket can still carry an earlier outlet's feed after a switch: only the outlet on screen may change the screen. */
const isOtherOutlet = (restaurantId?: string) => {
  const mine = useAuthStore.getState().currentOutlet?.id || useAdminStore.getState().restaurant.id
  return Boolean(restaurantId && mine && restaurantId !== mine)
}

/** The copy of the outlet kept from sign-in (switcher name, UPI ID on QR cards, receipt footer) follows what the server says now. */
function refreshOutletCopy(fresh: Restaurant) {
  const { outlets, setOutlets } = useAuthStore.getState()
  if (outlets.some((o) => o.id === fresh.id)) setOutlets(outlets.map((o) => (o.id === fresh.id ? { ...o, ...fresh } : o)))
}

/** What a live event says about the order itself. Its items and outlet are left out: status events do not carry the item list. */
function liveFields(held: Order, incoming?: Order): Partial<Order> {
  if (!incoming || isStaleEvent(held, incoming)) return {}
  const fields: Partial<Order> & { restaurant?: unknown } = { ...incoming }
  delete fields.items
  delete fields.restaurant
  return fields
}

/** Only the fields the menu API takes for add-on groups, with prices as numbers (T-082) */
function cleanModifiers(mods?: Modifier[]): Modifier[] | undefined {
  if (!Array.isArray(mods)) return mods
  return mods.map((m) => ({
    id: m.id,
    name: m.name,
    type: m.type,
    isRequired: Boolean(m.isRequired),
    options: (m.options || []).map((o) => ({ name: o.name, price: Number(o.price) || 0 })),
  }))
}

export const useAdminStore = create<AdminStore>((set, get) => ({
  restaurant: DEFAULT_RESTAURANT,
  tables: [],
  menuItems: [],
  categories: [],
  categoryNameMap: {},
  activeOrders: [],
  todaySales: DEFAULT_SALES,
  todayTotals: null,
  ordersLoadFailed: false,
  tablesLoadFailed: false,
  menuLoadFailed: false,
  isLoading: false,
  error: null,

  fetchDashboardData: async (slug?: string) => {
    const targetSlug = slug || useAuthStore.getState().currentOutlet?.slug || ''
    if (!targetSlug) {
      shownSlug = null
      set({
        restaurant: DEFAULT_RESTAURANT,
        tables: [],
        categories: [],
        categoryNameMap: {},
        menuItems: [],
        activeOrders: [],
        todaySales: DEFAULT_SALES,
        isLoading: false,
      })
      return
    }
    if (get().isLoading && shownSlug === targetSlug) return
    // another outlet: its predecessor's orders, tables and menu must not stay on screen (and be acted on) under the new name
    const switching = shownSlug !== null && shownSlug !== targetSlug
    shownSlug = targetSlug
    const superseded = () => shownSlug !== targetSlug
    set({
      isLoading: true,
      error: null,
      ...(switching ? { restaurant: DEFAULT_RESTAURANT, tables: [], categories: [], categoryNameMap: {}, menuItems: [], activeOrders: [], todaySales: DEFAULT_SALES, todayTotals: null } : {}),
    })
    const startedAt = Date.now()
    get().initSocketSync(targetSlug) // listen before reading, so an order placed during the read is not missed
    try {
      const restaurantData = await api.restaurants.get(targetSlug).catch(() => null)
      const restId = restaurantData?.id || undefined

      let ordersFailed = false
      const [tablesData, publicMenuData, readList] = await Promise.all([
        // T-037: a failed read keeps the tables already on screen instead of showing "No tables configured"
        api.tables.list(restId, targetSlug).catch(() => null),
        api.menu.getPublic(targetSlug).catch(() => null),
        readOrders(targetSlug, () => { ordersFailed = true; return [] }),
      ])
      if (superseded()) return
      if (restaurantData) refreshOutletCopy(restaurantData)
      // likewise a failed read keeps the orders, menu and outlet details already on screen (they belong to this outlet)
      const ordersData = ordersFailed && get().activeOrders.length > 0 ? get().activeOrders : mergeOrderList(readList, get().activeOrders, startedAt, arrivedAt)
      const sales = computeSalesSummary(ordersData)
      const categoriesList = publicMenuData ? publicMenuData.categories || [] : get().categories
      const catMap = Object.fromEntries(categoriesList.map((c) => [c.id, c.name]))

      // Synchronize table status with real live orders to prevent stale 'PREPPING' flags
      const synchronizedTables = tablesData ? syncTablesWithOrders(tablesData, ordersData) : get().tables

      set({
        restaurant: restaurantData ?? get().restaurant,
        tables: synchronizedTables,
        categories: categoriesList,
        categoryNameMap: catMap,
        menuItems: publicMenuData ? publicMenuData.items || [] : get().menuItems,
        activeOrders: ordersData,
        todaySales: sales,
        ordersLoadFailed: ordersFailed,
        tablesLoadFailed: !tablesData && synchronizedTables.length === 0,
        menuLoadFailed: !publicMenuData && get().menuItems.length === 0,
        isLoading: false,
      })

      void get().refreshTodayTotals(targetSlug)
    } catch (err) {
      if (!superseded()) set({ error: errMsg(err), isLoading: false })
    }
  },

  refreshTodayTotals: async (slug) => {
    const target = slug || useAuthStore.getState().currentOutlet?.slug
    if (!target) return
    // only managers may read the totals: asking for anyone else is a refused call after every order
    if (!canReadReports(useAuthStore.getState().user?.role)) return
    try {
      // every order today on every plan, not only plans with Analytics (T-112)
      const t = await api.reports.today(target)
      if (shownSlug && shownSlug !== target) return
      set({ todayTotals: { netSales: Number(t?.netSales ?? 0), orders: Number(t?.orders ?? 0) } })
    } catch {
      set({ todayTotals: null }) // not allowed for this role, or offline: the dashboard falls back to the orders it has
    }
  },

  resyncOrders: (slug) => {
    const target = slug || useAuthStore.getState().currentOutlet?.slug
    if (!target) return Promise.resolve()
    if (adminResync?.slug === target) return adminResync.done
    useConnectionStore.getState().syncStarted()
    const startedAt = Date.now()
    const done = (async () => {
      try {
        joinAdminRoom(target)
        const read = await readOrders(target)
        useConnectionStore.getState().syncFinished(true)
        if (shownSlug && shownSlug !== target) return
        const list = mergeOrderList(read, get().activeOrders, startedAt, arrivedAt)
        set((s) => ({ activeOrders: list, todaySales: computeSalesSummary(list), tables: syncTablesWithOrders(s.tables, list) }))
      } catch {
        useConnectionStore.getState().syncFinished(false)
      } finally {
        if (adminResync?.slug === target) adminResync = null
      }
    })()
    adminResync = { slug: target, done }
    return done
  },

  initSocketSync: (slug) => {
    if (!slug) return
    joinAdminRoom(slug)
    if (socketListening) return
    socketListening = true

    const socket = getSocket()

    socket.on('order:new', (order: Order) => {
      if (isOtherOutlet(order.restaurantId)) return
      arrivedAt[order.id] = Date.now()
      set((s) => {
        const nextOrders = [order, ...s.activeOrders.filter((o) => o.id !== order.id)]
        const nextTables = s.tables.map((t) =>
          isSameTableNumber(t.tableNumber, order.tableNumber) ? { ...t, status: 'PREPPING' as TableStatus } : t
        )
        return {
          activeOrders: nextOrders,
          tables: nextTables,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    })

    socket.on('menu:availability', (p: { id: string; name: string; isAvailable: boolean; auto: boolean }) => {
      set((s) => ({ menuItems: s.menuItems.map((m) => (m.id === p.id ? { ...m, isAvailable: p.isAvailable } : m)) }))
      if (get().restaurant.outOfStockNotification !== false) {
        toast.info(p.isAvailable ? `${p.name} is available again` : `${p.name} is sold out${p.auto ? ' (an ingredient ran out)' : ''}`)
      }
    })

    socket.on('order:status', ({ orderId, status, order }: { orderId: string; status: OrderStatus; order?: Order }) => {
      if (isOtherOutlet(order?.restaurantId)) return
      if (status === 'READY' && get().restaurant.orderReadyChime !== false) {
        const o = get().activeOrders.find((x) => x.id === orderId)
        playKitchenChime()
        toast.info(`Order ${orderId.slice(-3)} is ready${o?.tableNumber ? ` for table ${o.tableNumber}` : ''}`)
      }
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === orderId ? { ...o, ...liveFields(o, order), orderStatus: status } : o
        )
        const targetOrder = nextOrders.find((o) => o.id === orderId)
        let nextTables = s.tables
        if (targetOrder) {
          const tableOrders = nextOrders.filter((o) => isSameTableNumber(o.tableNumber, targetOrder.tableNumber))
          const openOrders = tableOrders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
          let nextTableStatus: TableStatus = 'VACANT'
          if (openOrders.length > 0) {
            const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
            if (hasCooking) {
              nextTableStatus = 'PREPPING'
            } else {
              const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
              nextTableStatus = hasUnpaid ? 'OCCUPIED' : 'SERVED'
            }
          }
          nextTables = s.tables.map((t) =>
            isSameTableNumber(t.tableNumber, targetOrder.tableNumber) ? { ...t, status: nextTableStatus } : t
          )
        }
        return {
          activeOrders: nextOrders,
          tables: nextTables,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    })

    socket.on('order:updated', ({ order: updatedOrder }: { orderId: string; order: Order }) => {
      if (!updatedOrder) return
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === updatedOrder.id && !isStaleEvent(o, updatedOrder) ? { ...o, ...updatedOrder } : o
        )
        return {
          activeOrders: nextOrders,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    })

    socket.on('order:paid', ({ orderId, order }: { orderId: string; order?: Order }) => {
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === orderId ? { ...o, ...liveFields(o, order), paymentStatus: 'PAID' as PaymentStatus } : o
        )
        const targetOrder = nextOrders.find((o) => o.id === orderId)
        let nextTables = s.tables
        if (targetOrder) {
          const tableOrders = nextOrders.filter((o) => isSameTableNumber(o.tableNumber, targetOrder.tableNumber))
          const openOrders = tableOrders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
          let nextTableStatus: TableStatus = 'VACANT'
          if (openOrders.length > 0) {
            const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
            if (hasCooking) {
              nextTableStatus = 'PREPPING'
            } else {
              const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
              nextTableStatus = hasUnpaid ? 'OCCUPIED' : 'SERVED'
            }
          }
          nextTables = s.tables.map((t) =>
            isSameTableNumber(t.tableNumber, targetOrder.tableNumber) ? { ...t, status: nextTableStatus } : t
          )
        }
        return {
          activeOrders: nextOrders,
          tables: nextTables,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    })
    socket.on('table:status', (updatedTable: Table) => {
      if (isOtherOutlet(updatedTable.restaurantId)) return
      set((s) => ({
        tables: s.tables.map((t) =>
          t.id === updatedTable.id || isSameTableNumber(t.tableNumber, updatedTable.tableNumber)
            ? { ...t, status: updatedTable.status }
            : t
        ),
      }))
    })
  },

  updateTableStatus: async (tableId, status) => {
    // Optimistic UI update
    set((s) => ({
      tables: s.tables.map((t) => (t.id === tableId ? { ...t, status } : t)),
    }))

    try {
      await api.tables.updateStatus(tableId, status)
    } catch (err) {
      undoFailed(err, 'update the table status')
    }
  },

  addTable: async (tableNumber: string, limitOverrideReason?: string) => {
    const restaurantId = get().restaurant.id || useAuthStore.getState().currentOutlet?.id
    if (!restaurantId) throw new Error("No active outlet selected")
    const created = await api.tables.create({ restaurantId, tableNumber, ...(limitOverrideReason ? { limitOverrideReason } : {}) })
    set((s) => ({
      tables: [...s.tables, created].sort((a, b) =>
        a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true })
      ),
    }))
    return created
  },

  deleteTable: async (tableId: string) => {
    await api.tables.delete(tableId)
    set((s) => ({
      tables: s.tables.filter((t) => t.id !== tableId),
    }))
  },

  toggleMenuAvailability: async (menuItemId) => {
    const item = get().menuItems.find((m) => m.id === menuItemId)
    if (!item) return
    const nextAvailability = !item.isAvailable

    // Optimistic UI update
    set((s) => ({
      menuItems: s.menuItems.map((m) =>
        m.id === menuItemId ? { ...m, isAvailable: nextAvailability } : m
      ),
    }))

    try {
      await api.menu.updateAvailability(menuItemId, nextAvailability)
    } catch (err) {
      undoFailed(err, 'change availability')
    }
  },

  updateMenuPrice: async (menuItemId, price) => {
    set((s) => ({
      menuItems: s.menuItems.map((m) =>
        m.id === menuItemId ? { ...m, price } : m
      ),
    }))

    try {
      await api.menu.updatePrice(menuItemId, price)
    } catch (err) {
      undoFailed(err, 'update the price')
    }
  },

  // Both throw when the server refuses, so the form stays open with what was typed
  addMenuItem: async (item) => {
    // Optimistic UI update
    set((s) => ({
      menuItems: [item, ...s.menuItems],
    }))

    try {
      const restId = get().restaurant.id || useAuthStore.getState().currentOutlet?.id
      const restSlug = get().restaurant.slug || useAuthStore.getState().currentOutlet?.slug || ''
      const created = await api.menu.createItem({
        name: item.name,
        description: item.description,
        price: item.price,
        categoryId: item.categoryId,
        isVeg: item.isVeg,
        imageUrl: item.imageUrl,
        restaurantId: restId,
        restaurantSlug: restSlug,
        modifiers: cleanModifiers(item.modifiers),
      })
      if (created?.id) {
        set((s) => ({
          menuItems: s.menuItems.map((m) => (m.id === item.id ? { ...created } : m)),
        }))
      }
    } catch (err) {
      set((s) => ({ menuItems: s.menuItems.filter((m) => m.id !== item.id) }))
      throw err
    }
  },

  updateMenuItem: async (item) => {
    const before = get().menuItems.find((m) => m.id === item.id)
    // Optimistic UI update
    set((s) => ({
      menuItems: s.menuItems.map((m) => (m.id === item.id ? item : m)),
    }))

    try {
      await api.menu.updateItem(item.id, {
        name: item.name,
        description: item.description,
        price: item.price,
        categoryId: item.categoryId,
        isVeg: item.isVeg,
        imageUrl: item.imageUrl,
        modifiers: cleanModifiers(item.modifiers),
      })
    } catch (err) {
      if (before) set((s) => ({ menuItems: s.menuItems.map((m) => (m.id === item.id ? before : m)) }))
      throw err
    }
  },

  deleteMenuItem: async (id: string) => {
    await api.menu.deleteItem(id)
    set((s) => ({ menuItems: s.menuItems.filter((m) => m.id !== id) }))
  },

  renameCategory: async (id: string, name: string) => {
    const updated = await api.menu.updateCategory(id, { name })
    set((s) => ({
      categories: s.categories.map((c) => (c.id === id ? { ...c, name: updated.name } : c)),
      categoryNameMap: { ...s.categoryNameMap, [id]: updated.name },
    }))
  },

  addCategory: async (name: string) => {
    const restaurantId = get().restaurant.id || useAuthStore.getState().currentOutlet?.id
    const restaurantSlug = get().restaurant.slug || useAuthStore.getState().currentOutlet?.slug || ''
    const sortOrder = get().categories.length + 1
    const created = await api.menu.createCategory({ name, restaurantId, restaurantSlug, sortOrder })
    set((s) => ({
      categories: [...s.categories, created],
      categoryNameMap: { ...s.categoryNameMap, [created.id]: created.name },
    }))
    return created
  },

  deleteCategory: async (id: string) => {
    await api.menu.deleteCategory(id)
    set((s) => {
      const nextCats = s.categories.filter((c) => c.id !== id)
      const nextMap = { ...s.categoryNameMap }
      delete nextMap[id]
      return { categories: nextCats, categoryNameMap: nextMap }
    })
  },

  updateSettings: async (settings, slug = useAuthStore.getState().currentOutlet?.slug) => {
    // never guess an outlet: saving settings to the wrong restaurant is worse than refusing to save
    if (!slug) throw new Error('No outlet is selected, so nothing was saved. Choose an outlet and try again.')
    const previous = get().restaurant
    set((s) => ({
      restaurant: { ...s.restaurant, ...settings },
    }))

    try {
      const updated = await api.restaurants.updateSettings(slug, settings)
      if (updated) {
        refreshOutletCopy(updated)
        // the owner may have switched outlet while this was saving
        set((s) => (s.restaurant.id === previous.id ? { restaurant: { ...s.restaurant, ...updated } } : {}))
      }
    } catch (err) {
      if (get().restaurant.id === previous.id) set({ restaurant: previous }) // the server refused: do not keep showing values that were not saved
      throw err
    }
  },

  addOrder: (order) =>
    set((s) => {
      if (s.activeOrders.some((o) => o.id === order.id)) return {} // the live feed was faster than the reply to our own request
      const nextOrders = [order, ...s.activeOrders]
      return {
        activeOrders: nextOrders,
        todaySales: computeSalesSummary(nextOrders),
      }
    }),

  settleOrder: async (orderId, paymentStatus) => {
    set((s) => {
      const nextOrders = s.activeOrders.map((o) =>
        o.id === orderId
          ? { ...o, paymentStatus }
          : o
      )
      const targetOrder = s.activeOrders.find((o) => o.id === orderId)
      let nextTables = s.tables
      if (targetOrder) {
        const tableOrders = nextOrders.filter((o) => isSameTableNumber(o.tableNumber, targetOrder.tableNumber))
        const openOrders = tableOrders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
        let nextTableStatus: TableStatus = 'VACANT'
        if (openOrders.length > 0) {
          const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
          if (hasCooking) {
            nextTableStatus = 'PREPPING'
          } else {
            const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
            nextTableStatus = hasUnpaid ? 'OCCUPIED' : 'SERVED'
          }
        }
        nextTables = s.tables.map((t) =>
          isSameTableNumber(t.tableNumber, targetOrder.tableNumber) ? { ...t, status: nextTableStatus } : t
        )
      }
      return {
        activeOrders: nextOrders,
        tables: nextTables,
        todaySales: computeSalesSummary(nextOrders),
      }
    })

    try {
      if (paymentStatus === 'PAID') {
        await api.orders.markPaid(orderId)
      }
    } catch (err) {
      undoFailed(err, 'mark the order as paid')
    }
  },

  cancelOrder: async (orderId: string, reason: string) => {
    try {
      const updated = await api.orders.cancel(orderId, { reason })
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === orderId ? { ...o, ...updated, orderStatus: 'CANCELLED' as const } : o
        )
        const targetOrder = s.activeOrders.find((o) => o.id === orderId)
        let nextTables = s.tables
        if (targetOrder) {
          const tableOrders = nextOrders.filter((o) => isSameTableNumber(o.tableNumber, targetOrder.tableNumber))
          const openOrders = tableOrders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
          let nextTableStatus: TableStatus = 'VACANT'
          if (openOrders.length > 0) {
            const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
            if (hasCooking) {
              nextTableStatus = 'PREPPING'
            } else {
              const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
              nextTableStatus = hasUnpaid ? 'OCCUPIED' : 'SERVED'
            }
          }
          nextTables = s.tables.map((t) =>
            isSameTableNumber(t.tableNumber, targetOrder.tableNumber) ? { ...t, status: nextTableStatus } : t
          )
        }
        return {
          activeOrders: nextOrders,
          tables: nextTables,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    } catch (err) {
      console.error('Failed to cancel order via API:', err)
      throw err
    }
  },

  setServiceCharge: async (orderId: string, include: boolean) => {
    const updated = await api.orders.setServiceCharge(orderId, include)
    set((s) => {
      const nextOrders = s.activeOrders.map((o) => (o.id === orderId ? { ...o, ...updated } : o))
      return { activeOrders: nextOrders, todaySales: computeSalesSummary(nextOrders) }
    })
  },

  editOrderItems: async (orderId: string, items: EditOrderItems) => {
    try {
      const updated = await api.orders.editItems(orderId, { items })
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === orderId ? { ...o, ...updated } : o
        )
        return {
          activeOrders: nextOrders,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    } catch (err) {
      console.error('Failed to edit order items via API:', err)
      throw err
    }
  },

  processRefund: async (orderId: string, refundData: RefundRequest) => {
    try {
      const updated = await api.orders.processRefund(orderId, refundData)
      set((s) => {
        const nextOrders = s.activeOrders.map((o) =>
          o.id === orderId ? { ...o, ...updated } : o
        )
        return {
          activeOrders: nextOrders,
          todaySales: computeSalesSummary(nextOrders),
        }
      })
    } catch (err) {
      console.error('Failed to process refund via API:', err)
      throw err
    }
  },

  archiveOrder: async (orderId) => {
    // an order with an unpaid bill stays active until it is paid or settled by staff
    if (get().activeOrders.find((o) => o.id === orderId)?.paymentStatus === 'PENDING') {
      toast.error('The bill is still unpaid. Mark it paid (or settle it) before closing the order.')
      return
    }
    set((s) => {
      const nextOrders = s.activeOrders.map((o) =>
        o.id === orderId
          ? { ...o, orderStatus: 'COMPLETED' as const }
          : o
      )
      const targetOrder = s.activeOrders.find((o) => o.id === orderId)
      let nextTables = s.tables
      if (targetOrder) {
        const tableOrders = nextOrders.filter((o) => isSameTableNumber(o.tableNumber, targetOrder.tableNumber))
        const openOrders = tableOrders.filter((o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED')
        let nextTableStatus: TableStatus = 'VACANT'
        if (openOrders.length > 0) {
          const hasCooking = openOrders.some((o) => o.orderStatus === 'RECEIVED' || o.orderStatus === 'PREPARING')
          if (hasCooking) {
            nextTableStatus = 'PREPPING'
          } else {
            const hasUnpaid = openOrders.some((o) => o.paymentStatus === 'PENDING')
            nextTableStatus = hasUnpaid ? 'OCCUPIED' : 'SERVED'
          }
        } else {
          nextTableStatus = 'VACANT'
        }
        nextTables = s.tables.map((t) =>
          isSameTableNumber(t.tableNumber, targetOrder.tableNumber) ? { ...t, status: nextTableStatus } : t
        )
      }
      return {
        activeOrders: nextOrders,
        tables: nextTables,
      }
    })

    try {
      await api.orders.updateStatus(orderId, 'COMPLETED')
    } catch (err) {
      undoFailed(err, 'close the order')
    }
  },

  setRestaurantName: (name) =>
    set((s) => ({
      restaurant: { ...s.restaurant, name },
    })),

  tableByNumber: (tableNumber) =>
    get().tables.find((t) => isSameTableNumber(t.tableNumber, tableNumber)),
}))

// Today's totals follow live order changes, re-read at most every few seconds (T-087)
let totalsTimer: ReturnType<typeof setTimeout> | undefined
useAdminStore.subscribe((state, prev) => {
  if (state.activeOrders === prev.activeOrders || state.isLoading) return
  if (totalsTimer) clearTimeout(totalsTimer)
  totalsTimer = setTimeout(() => void useAdminStore.getState().refreshTodayTotals(), 4000)
})

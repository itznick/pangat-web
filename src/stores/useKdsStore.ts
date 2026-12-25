// ─────────────────────────────────────────────────────────────────────────────
// useKdsStore – Kitchen Display System state connected to Pangat API
// Real-time kitchen tickets queue, status transitions, audio chime, and 86 items.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand'
import type { MenuItem, Order, OrderStatus } from '@/types/domain'
import { api, errMsg } from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { getSocket, joinKdsRoom } from '@/lib/socket'
import { toast } from '@/components/ui/toast'
import { useConnectionStore } from '@/lib/connection'
import { reconcileTickets, isStaleEvent } from '@/lib/kdsMerge'
import { createWakeLock, browserEnv, type WakeLockState } from '@/lib/wakeLock'
import { unlockAudio, isAudioReady } from '@/lib/sound'

export type KdsTicketStatus = Extract<OrderStatus, 'RECEIVED' | 'PREPARING' | 'READY' | 'DISPATCHED'>

export function getNextKdsStatus(order: Order): OrderStatus {
  if (order.orderStatus === 'RECEIVED') return 'PREPARING'
  if (order.orderStatus === 'PREPARING') return 'READY'
  if (order.orderType === 'DELIVERY') {
    if (order.orderStatus === 'READY') return 'DISPATCHED'
    if (order.orderStatus === 'DISPATCHED') return 'COMPLETED'
  }
  return 'COMPLETED'
}

interface KdsStore {
  tickets: Order[]
  soundEnabled: boolean
  /** The browser will really play sound (tablet was tapped). False after a reload until "Enable kitchen sound" is tapped. */
  audioReady: boolean
  wakeLock: WakeLockState
  wakeLockDetail?: string
  /** The server refused the kitchen feed (plan / switch): the page shows the upgrade notice */
  accessDenied: boolean
  chimeCount: number
  /** Counts new orders the kitchen should see a banner for, whether or not sound is on (a muted kitchen still needs to see it) */
  newOrderSeq: number
  outOfStockIds: Set<string>
  /** The outlet's dishes and category names, for the Out of Stock sheet (a chef on this screen never opens the admin app) */
  menuItems: MenuItem[]
  categoryNames: Record<string, string>
  isLoading: boolean
  /** The order list of this kitchen has been read at least once: an empty board before that does not mean there is nothing to cook */
  boardRead: boolean
  /** Outlet alert preferences (Settings > Kitchen & stock) */
  alertNewOrders: boolean
  alertReady: boolean
  alertStockOut: boolean
  /** Outlet's expected prep time (minutes) used for amber/red thresholds */
  prepTargetMinutes: number

  // ── Async API sync ─────────────────────────────────────────────────────────
  fetchTickets: (slug?: string) => Promise<void>
  /** Re-read the authoritative list after a gap (reconnect, wake, online). Never empties the board if the read fails. */
  resync: (slug?: string) => Promise<void>
  initSocketSync: (slug?: string) => void

  // ── Mutations ──────────────────────────────────────────────────────────────
  addTicket: (order: Order) => void
  advanceTicket: (orderId: string) => Promise<void>
  sendBackTicket: (orderId: string, targetStatus: OrderStatus, reason: string) => Promise<void>
  archiveTicket: (orderId: string) => Promise<void>
  toggleOutOfStock: (menuItemId: string) => Promise<void>
  setSoundEnabled: (v: boolean) => void
  enableAudio: () => Promise<void>
  setWakeLock: (on: boolean) => Promise<void>

  // ── Selectors ──────────────────────────────────────────────────────────────
  ticketsByStatus: (status: KdsTicketStatus) => Order[]
}

/**
 * Tickets still in flight from earlier days stay visible, but we never pull the whole history. Always asked for with status OPEN:
 * the API returns the newest 100, so without it closed orders pushed waiting tickets off the board on a busy day.
 */
const recentWindowStart = () => new Date(Date.now() - 3 * 86_400_000).toISOString()

let kdsSocketListening = false
/** when each ticket last arrived over the socket: lets a refetch keep tickets newer than its snapshot */
const arrivedAt: Record<string, number> = {}
let resyncInFlight: { slug: string; done: Promise<void> } | null = null
/** The kitchen this screen is showing (from the page address), and its outlet id once known: other outlets' events and answers are dropped */
let shownSlug: string | null = null
let shownOutletId: string | undefined
const isOtherOutlet = (restaurantId?: string) => Boolean(restaurantId && shownOutletId && restaurantId !== shownOutletId)
let wakeLockCtl: ReturnType<typeof createWakeLock> | null = null

/** Tickets whose status change is on its way to the server: a second tap on the same ticket must not skip a stage. */
const moving = new Set<string>()

/** The kitchen's tap did not reach the server: say so and reload the real queue (never show a fake state). */
function undoKds(err: unknown, what: string, reloadMenu = false) {
  toast.error(errMsg(err, `Could not ${what}. Please try again.`))
  const slug = useAuthStore.getState().currentOutlet?.slug || useAuthStore.getState().user?.restaurantSlug
  if (!slug) return
  // resync merges with what is on screen (and survives a failed read); a plain refetch could drop an order that just arrived
  if (reloadMenu) void useKdsStore.getState().fetchTickets(slug)
  else void useKdsStore.getState().resync(slug)
}

export const useKdsStore = create<KdsStore>((set, get) => ({
  tickets: [],
  soundEnabled: true,
  audioReady: isAudioReady(),
  wakeLock: 'inactive' as WakeLockState,
  accessDenied: false,
  chimeCount: 0,
  newOrderSeq: 0,
  outOfStockIds: new Set<string>(),
  menuItems: [],
  categoryNames: {},
  isLoading: false,
  boardRead: false,
  alertNewOrders: true,
  alertReady: true,
  alertStockOut: true,
  prepTargetMinutes: 10,

  fetchTickets: async (slug?: string) => {
    if (!slug) {
      set({ tickets: [], isLoading: false })
      return
    }
    if (get().isLoading && shownSlug === slug) return
    if (shownSlug !== slug) {
      if (shownSlug) set({ tickets: [], boardRead: false, outOfStockIds: new Set<string>(), menuItems: [], categoryNames: {} }) // another kitchen's board
      shownOutletId = undefined
    }
    shownSlug = slug
    set({ isLoading: true })
    useConnectionStore.getState().syncStarted()
    const startedAt = Date.now()
    get().initSocketSync(slug) // listen before reading, so an order placed during the read is not missed
    try {
      const outlet = await api.restaurants.get(slug).catch(() => null)
      if (shownSlug !== slug) return
      if (outlet?.id) shownOutletId = outlet.id
      const [orders, menu] = await Promise.all([
        // not swallowed: if the order list cannot be read the board must say so, not show an empty kitchen
        api.orders.list(slug, { status: 'OPEN', startDate: recentWindowStart(), limit: 100 }),
        api.menu.getPublic(slug).catch(() => null),
      ])
      const menuItems: MenuItem[] = menu?.items ?? (outlet?.id ? await api.menu.getItems(outlet.id).catch(() => []) : [])

      if (shownSlug !== slug) return
      const kdsTickets = reconcileTickets(get().tickets, Array.isArray(orders) ? orders : [], startedAt, arrivedAt).tickets
      const outOfStock = new Set(
        Array.isArray(menuItems) ? menuItems.filter((m) => m && !m.isAvailable).map((m) => m.id) : []
      )

      set({
        tickets: kdsTickets,
        outOfStockIds: outOfStock,
        menuItems: Array.isArray(menuItems) ? menuItems : [],
        categoryNames: Object.fromEntries((menu?.categories ?? []).map((c) => [c.id, c.name])),
        isLoading: false,
        boardRead: true,
        // outlet details that could not be read leave the settings as they were
        ...(outlet ? {
          alertNewOrders: outlet.kdsNewOrderAlert ?? true,
          alertReady: outlet.orderReadyChime ?? true,
          alertStockOut: outlet.outOfStockNotification ?? true,
          prepTargetMinutes: outlet.operations?.avgPrepMinutes ?? 10,
        } : {}),
      })

      useConnectionStore.getState().syncFinished(true)
    } catch (err) {
      if (shownSlug !== slug) return
      console.error('Failed to fetch KDS tickets:', err)
      if ((err as { status?: number })?.status === 403 || (err as { status?: number })?.status === 402) set({ accessDenied: true })
      useConnectionStore.getState().syncFinished(false)
      set({ isLoading: false })
    }
  },

  resync: (slug?: string) => {
    const target = slug || useAuthStore.getState().currentOutlet?.slug || useAuthStore.getState().user?.restaurantSlug
    if (!target) return Promise.resolve()
    if (resyncInFlight?.slug === target) return resyncInFlight.done // overlapping triggers (reconnect + online + visible) collapse into one read
    const conn = useConnectionStore.getState()
    conn.syncStarted()
    const startedAt = Date.now()
    const done = (async () => {
      try {
        joinKdsRoom(target) // make sure the live room is joined again with the current token
        // NOT swallowed: a failed read must leave the board as it is and say so, never show an empty kitchen
        const orders = await api.orders.list(target, { status: 'OPEN', startDate: recentWindowStart(), limit: 100 })
        const list = Array.isArray(orders) ? orders : []
        useConnectionStore.getState().syncFinished(true)
        if (shownSlug && shownSlug !== target) return
        set((s) => {
          const r = reconcileTickets(s.tickets, list, startedAt, arrivedAt)
          const ring = r.missedNew.length > 0 && s.soundEnabled && s.alertNewOrders
          const seen = r.missedNew.length > 0 && s.alertNewOrders
          return { tickets: r.tickets, boardRead: true, accessDenied: false, chimeCount: ring ? s.chimeCount + 1 : s.chimeCount, newOrderSeq: seen ? s.newOrderSeq + 1 : s.newOrderSeq }
        })
      } catch (err) {
        const status = (err as { status?: number })?.status
        // 401 is handled globally (sign-out); 403/402 means the kitchen feed was withdrawn: show the notice, keep the last known board
        if (status === 403 || status === 402) set({ accessDenied: true })
        useConnectionStore.getState().syncFinished(false)
      } finally {
        if (resyncInFlight?.slug === target) resyncInFlight = null
      }
    })()
    resyncInFlight = { slug: target, done }
    return done
  },

  enableAudio: async () => {
    const r = await unlockAudio()
    set({ audioReady: r === 'ready' })
    if (r !== 'ready') toast.error(r === 'unsupported' ? 'This browser cannot play kitchen sounds.' : 'The browser blocked sound. Tap the screen once and try again.')
  },

  setWakeLock: async (on) => {
    wakeLockCtl ??= createWakeLock(browserEnv(), (state, detail) => set({ wakeLock: state, wakeLockDetail: detail }))
    if (on) await wakeLockCtl.enable()
    else await wakeLockCtl.disable()
  },

  initSocketSync: (slug?: string) => {
    if (!slug) return
    joinKdsRoom(slug)
    if (kdsSocketListening) return
    kdsSocketListening = true

    const socket = getSocket()

    socket.on('order:new', (order: Order) => {
      if (isOtherOutlet(order.restaurantId)) return
      arrivedAt[order.id] = Date.now()
      set((s) => {
        const already = s.tickets.some((t) => t.id === order.id) // a replayed event must not ring the kitchen twice
        return {
          tickets: [order, ...s.tickets.filter((t) => t.id !== order.id)],
          chimeCount: !already && s.soundEnabled && s.alertNewOrders ? s.chimeCount + 1 : s.chimeCount,
          newOrderSeq: !already && s.alertNewOrders ? s.newOrderSeq + 1 : s.newOrderSeq,
        }
      })
    })

    socket.on('menu:availability', (p: { id: string; name: string; isAvailable: boolean; auto: boolean }) => {
      set((s) => {
        const next = new Set(s.outOfStockIds)
        if (p.isAvailable) next.delete(p.id)
        else next.add(p.id)
        return { outOfStockIds: next, menuItems: s.menuItems.map((m) => (m.id === p.id ? { ...m, isAvailable: p.isAvailable } : m)) }
      })
      if (get().alertStockOut) {
        toast.info(p.isAvailable ? `${p.name} is available again` : `${p.name} is sold out${p.auto ? ' (ingredient ran out)' : ''}`)
      }
    })

    socket.on('order:status', ({ orderId, status, order }: { orderId: string; status: OrderStatus; order?: Order }) => {
      set((s) => {
        if (status === 'COMPLETED' || status === 'CANCELLED') {
          return { tickets: s.tickets.filter((t) => t.id !== orderId) }
        }
        const updated = s.tickets.map((t) =>
          // updatedAt too: a list read just before this change must not put the ticket back in the earlier column
          t.id === orderId ? { ...t, orderStatus: status, updatedAt: order?.updatedAt ?? t.updatedAt, ...(status === 'READY' && !t.readyAt ? { readyAt: new Date().toISOString() } : {}) } : t
        )
        // The kitchen display never chimes for READY: the cook just tapped it. The ready chime is for front-of-house (admin board).
        return { tickets: updated }
      })
    })

    socket.on('order:updated', ({ order }: { orderId: string; order: Order }) => {
      if (!order) return
      set((s) => {
        if (isStaleEvent(s.tickets.find((t) => t.id === order.id), order)) return {} // older than what we already show
        return { tickets: s.tickets.map((t) => (t.id === order.id ? { ...t, ...order } : t)) }
      })
    })
  },

  addTicket: (order) =>
    set((s) => ({
      tickets: [order, ...s.tickets],
      chimeCount: s.soundEnabled && s.alertNewOrders ? s.chimeCount + 1 : s.chimeCount,
    })),

  sendBackTicket: async (orderId: string, targetStatus: OrderStatus, reason: string) => {
    if (moving.has(orderId)) return
    moving.add(orderId)
    // Optimistic regression
    set((s) => ({
      tickets: s.tickets.map((t) =>
        // a dish sent back is not ready any more: forget the old ready time so a later "ready" shows the new one
        t.id === orderId ? { ...t, orderStatus: targetStatus, readyAt: targetStatus === 'READY' ? t.readyAt : null } : t
      ),
    }))

    try {
      await api.orders.regressStatus(orderId, { targetStatus, reason })
    } catch (err) {
      undoKds(err, 'send the ticket back')
    } finally {
      moving.delete(orderId)
    }
  },

  advanceTicket: async (orderId) => {
    const currentTicket = get().tickets.find((t) => t.id === orderId)
    if (!currentTicket) return

    // one change per ticket at a time: a double tap would otherwise send READY on top of PREPARING and skip a stage
    if (moving.has(orderId)) return
    moving.add(orderId)

    const nextStatus = getNextKdsStatus(currentTicket)

    // Optimistic update
    set((s) => {
      const tickets = s.tickets.map((t) => {
        if (t.id !== orderId) return t
        // the card's timer stops at readyAt: set it now, or a ready ticket keeps counting and can flash OVERDUE
        return { ...t, orderStatus: nextStatus, ...(nextStatus === 'READY' ? { readyAt: new Date().toISOString() } : {}) }
      })
      const filtered = tickets.filter((t) => t.orderStatus !== 'COMPLETED')
      return { tickets: filtered }
    })

    try {
      await api.orders.updateStatus(orderId, nextStatus)
    } catch (err) {
      undoKds(err, 'move the ticket')
    } finally {
      moving.delete(orderId)
    }
  },

  archiveTicket: async (orderId) => {
    // a ticket with an unpaid bill stays on the board until the bill is settled
    const t = get().tickets.find((x) => x.id === orderId)
    if (t?.paymentStatus === 'PENDING') {
      toast.error('The bill is still unpaid. It can be closed once it is paid or settled by the cashier.')
      return
    }
    if (moving.has(orderId)) return
    moving.add(orderId)
    set((s) => ({
      tickets: s.tickets.filter((t) => t.id !== orderId),
    }))

    try {
      await api.orders.updateStatus(orderId, 'COMPLETED')
    } catch (err) {
      undoKds(err, 'close the ticket')
    } finally {
      moving.delete(orderId)
    }
  },

  toggleOutOfStock: async (menuItemId) => {
    const currentOut = get().outOfStockIds.has(menuItemId)
    const nextAvailability = currentOut // If currently out-of-stock, next is available (true)

    set((s) => {
      const next = new Set(s.outOfStockIds)
      if (next.has(menuItemId)) {
        next.delete(menuItemId)
      } else {
        next.add(menuItemId)
      }
      return { outOfStockIds: next }
    })

    try {
      await api.menu.updateAvailability(menuItemId, nextAvailability)
    } catch (err) {
      undoKds(err, 'change availability', true)
    }
  },

  setSoundEnabled: (v) => set({ soundEnabled: v }),

  ticketsByStatus: (status) =>
    get().tickets.filter((t) => t.orderStatus === status),
}))

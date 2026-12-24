// ─────────────────────────────────────────────────────────────────────────────
// useCartStore & useOrderTrackingStore – Diner state with Session Persistence
// Restores active cart and table session across accidental browser refresh.
// ─────────────────────────────────────────────────────────────────────────────

import { billTotals, fromPaise, linePaise, toPaise } from '@/lib/money'
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { Order, OrderItem, SelectedModifier, OrderStatus, OrderFeedback } from '@/types/domain'

// ── Local cart entry (extends OrderItem with a client-side key) ───────────────

export interface CartEntry extends OrderItem {
  /** Client-only UUID — used for React keying and targeted mutations */
  _localId: string
  /** Mirror of MenuItem.isVeg for dietary filter display */
  isVeg: boolean
}

// ── Dietary filter (UI concern stored here to co-locate with cart) ────────────

export type DietaryFilter = 'ALL' | 'VEG' | 'NON_VEG'

// ── Store shape ────────────────────────────────────────────────────────────────

interface CartStore {
  /** The cart of the outlet on screen */
  entries: CartEntry[]
  dietaryFilter: DietaryFilter
  /** The outlet `entries` belongs to (this tab only, never saved: two tabs can show two outlets) */
  outlet: string | null
  /** Saved carts by outlet slug: opening another restaurant's menu must not empty this one's cart */
  carts: Record<string, CartEntry[]>
  /** Show this outlet's own cart */
  openOutlet: (slug: string) => void

  // ── Mutations ──────────────────────────────────────────────────────────────
  addItem: (item: Omit<CartEntry, '_localId'>) => void
  removeItem: (localId: string) => void
  incrementItem: (localId: string) => void
  decrementItem: (localId: string) => void
  updateModifiers: (localId: string, mods: SelectedModifier[]) => void
  clearCart: () => void
  /** Drop cart lines whose dish is not on the live menu (e.g. a cart saved before the menu was rebuilt). Returns how many were removed. */
  pruneMissing: (validMenuItemIds: Iterable<string>) => number
  /** Bring each line's dish and add-on prices up to the live menu, so checkout shows what the server will charge. Returns how many lines changed. */
  reprice: (items: { id: string; price: number; modifiers?: { id: string; options: { name: string; price: number }[] }[] }[]) => number
  setDietaryFilter: (filter: DietaryFilter) => void

  // ── Computed selectors ─────────────────────────────────────────────────────
  itemCount: () => number
  subtotal: () => number
  gstAmount: (gstPct: number, svcPct?: number) => number
  /** Service charge is a % of the food subtotal, shown as its own line */
  serviceChargeAmount: (svcPct: number) => number
  total: (gstPct: number, svcPct?: number) => number

  // ── Serialise for order placement ─────────────────────────────────────────
  toOrderItems: () => OrderItem[]
}

// ── Implementation ─────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

/** The server accepts 1-99 of a line and at most 60 lines per order; the cart enforces the same so the guest never meets a cryptic error. */
export const MAX_LINE_QTY = 99

/** Every outlet's cart, with the one on screen up to date and empty ones left out. */
const savedCarts = (s: Pick<CartStore, 'outlet' | 'entries' | 'carts'>): Record<string, CartEntry[]> => {
  if (s.outlet === null) return s.carts
  const carts = { ...s.carts }
  if (s.entries.length > 0) carts[s.outlet] = s.entries
  else delete carts[s.outlet]
  return carts
}

const sameLine = (a: Omit<CartEntry, '_localId'>, b: CartEntry) =>
  a.menuItemId === b.menuItemId &&
  (a.notes || '').trim() === (b.notes || '').trim() &&
  a.selectedModifiers.length === b.selectedModifiers.length &&
  [...a.selectedModifiers].map((m) => `${m.name}|${m.price}`).sort().join(',') ===
    [...b.selectedModifiers].map((m) => `${m.name}|${m.price}`).sort().join(',')

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      entries: [],
      dietaryFilter: 'ALL',
      outlet: null,
      carts: {},

      openOutlet: (slug) =>
        set((s) => {
          if (s.outlet === slug) return s
          // a cart saved before carts were kept per outlet has no owner yet: it goes to the menu being opened, which drops foreign dishes
          if (s.outlet === null) return { outlet: slug, entries: s.entries.length > 0 ? s.entries : s.carts[slug] ?? [] }
          return { outlet: slug, carts: savedCarts(s), entries: s.carts[slug] ?? [] }
        }),

      // ── Mutations ────────────────────────────────────────────────────────────

      // Adding the same dish with the same choices again raises its quantity instead of piling up identical lines
      addItem: (item) =>
        set((s) => {
          const existing = s.entries.find((e) => sameLine(item, e))
          if (existing) {
            return {
              entries: s.entries.map((e) =>
                e === existing ? { ...e, quantity: Math.min(MAX_LINE_QTY, e.quantity + Math.max(1, item.quantity)) } : e
              ),
            }
          }
          return { entries: [...s.entries, { ...item, quantity: Math.min(MAX_LINE_QTY, Math.max(1, item.quantity)), _localId: uid() }] }
        }),

      removeItem: (localId) =>
        set((s) => ({
          entries: s.entries.filter((e) => e._localId !== localId),
        })),

      incrementItem: (localId) =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e._localId === localId ? { ...e, quantity: Math.min(MAX_LINE_QTY, e.quantity + 1) } : e
          ),
        })),

      decrementItem: (localId) =>
        set((s) => ({
          entries: s.entries
            .map((e) =>
              e._localId === localId ? { ...e, quantity: e.quantity - 1 } : e
            )
            .filter((e) => e.quantity > 0),
        })),

      updateModifiers: (localId, mods) =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e._localId === localId ? { ...e, selectedModifiers: mods } : e
          ),
        })),

      clearCart: () => set({ entries: [] }),

      setDietaryFilter: (filter) => set({ dietaryFilter: filter }),

      // ── Computed selectors ─────────────────────────────────────────────────────

      itemCount: () =>
        get().entries.reduce((sum, e) => sum + e.quantity, 0),

      // All in whole paise, the same maths as the bill, so the cart total always equals what the server charges (T-095)
      subtotal: () =>
        fromPaise(get().entries.reduce((sum, e) => sum + linePaise(e.price, e.selectedModifiers.map((m) => m.price), e.quantity || 1), 0)),

      // GST is on food + service charge (+ delivery fee, which checkout adds), as on the bill (T-097)
      gstAmount: (gstPct, svcPct = 0) => billTotals(toPaise(get().subtotal()), gstPct, svcPct).gst,

      serviceChargeAmount: (svcPct) => billTotals(toPaise(get().subtotal()), 0, svcPct || 0).serviceCharge,

      total: (gstPct, svcPct = 0) => billTotals(toPaise(get().subtotal()), gstPct, svcPct).total,

      // ── Serialise for order placement ─────────────────────────────────────────

      pruneMissing: (validMenuItemIds) => {
        const valid = new Set(validMenuItemIds)
        const before = get().entries.length
        const kept = get().entries.filter((e) => valid.has(e.menuItemId))
        if (kept.length !== before) set({ entries: kept })
        return before - kept.length
      },

      reprice: (items) => {
        const byId = new Map(items.map((i) => [i.id, i]))
        let changed = 0
        const next = get().entries.map((e) => {
          const live = byId.get(e.menuItemId)
          if (!live) return e
          const mods = e.selectedModifiers.map((m) => {
            const group = (live.modifiers || []).find((g) => g.id === m.modifierId) ?? (live.modifiers || []).find((g) => g.options.some((o) => o.name === m.name))
            const opt = group?.options.find((o) => o.name === m.name)
            return opt && Number(opt.price) !== Number(m.price) ? { ...m, price: Number(opt.price) } : m
          })
          const priceChanged = Number(live.price) !== Number(e.price)
          const modsChanged = mods.some((m, i) => m !== e.selectedModifiers[i])
          if (!priceChanged && !modsChanged) return e
          changed++
          return { ...e, price: Number(live.price), selectedModifiers: mods }
        })
        if (changed) set({ entries: next })
        return changed
      },

      toOrderItems: (): OrderItem[] =>
        get().entries.map((entry) => {
          // the server needs the order line, not the client-only bookkeeping fields
          const line: Record<string, unknown> = { ...entry }
          delete line._localId
          delete line.isVeg
          return line as unknown as OrderItem
        }),
    }),
    {
      name: 'pangat_diner_cart',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        entries: state.outlet === null ? state.entries : [],
        carts: savedCarts(state),
        dietaryFilter: state.dietaryFilter,
      }),
    }
  )
)

// Keep several open tabs in sync (scanning the QR code again opens another one): an order placed in one tab empties the cart in the
// others too, so the same food cannot be ordered twice from a forgotten tab, and an old tab never overwrites newer choices.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'pangat_diner_cart' || !e.newValue) return
    try {
      // take everything that is saved: a tab that kept its own value of any part would write it back, and the tabs would never settle
      const { entries = [], carts = {}, dietaryFilter = 'ALL' }: Pick<CartStore, 'entries' | 'carts' | 'dietaryFilter'> = JSON.parse(e.newValue).state ?? {}
      useCartStore.setState((s) => ({ carts, dietaryFilter, entries: s.outlet === null ? entries : carts[s.outlet] ?? [] }))
    } catch {
      /* unreadable value from another version: keep what this tab has */
    }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// useOrderTrackingStore – tracks a placed order with persistence
// ─────────────────────────────────────────────────────────────────────────────

interface OrderTrackingStore {
  order: Order | null
  /** Set immediately after successful order placement */
  placeOrder: (order: Order) => void
  /** Simulate backend status push (RECEIVED -> PREPARING -> READY -> COMPLETED) */
  advanceStatus: () => void
  /** Pay counter bill online via UPI */
  payOnlineUpi: () => void
  /** Submit 5-star customer experience feedback */
  submitFeedback: (feedback: Omit<OrderFeedback, 'submittedAt'>) => void
  clear: () => void
}

const STATUS_PROGRESSION: OrderStatus[] = [
  'RECEIVED',
  'PREPARING',
  'READY',
  'COMPLETED',
]

export const useOrderTrackingStore = create<OrderTrackingStore>()(
  persist(
    (set, get) => ({
      order: null,

      placeOrder: (order) => set({ order }),

      advanceStatus: () => {
        const { order } = get()
        if (!order) return
        const idx = STATUS_PROGRESSION.indexOf(order.orderStatus)
        if (idx < STATUS_PROGRESSION.length - 1) {
          const nextStatus = STATUS_PROGRESSION[idx + 1]
          set({
            order: { ...order, orderStatus: nextStatus },
          })
        }
      },

      payOnlineUpi: () => {
        const { order } = get()
        if (!order) return
        set({
          order: {
            ...order,
            paymentStatus: 'PAID',
            paymentMethod: 'UPI_INSTANT',
          },
        })
      },

      submitFeedback: (feedback) => {
        const { order } = get()
        if (!order) return
        set({
          order: {
            ...order,
            feedback: {
              ...feedback,
              submittedAt: new Date(),
            },
          },
        })
      },

      clear: () => set({ order: null }),
    }),
    {
      name: 'pangat_diner_order_session',
      storage: createJSONStorage(() => localStorage),
    }
  )
)

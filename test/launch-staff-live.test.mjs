/**
 * The staff screens' stores (console and kitchen display) run for real here, with a stand-in API and live feed:
 * live events in the shape the API sends, switching outlet, slow and failed reads. No browser and no server needed.
 */
import { describe, it, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { writeFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rolldown } from 'rolldown'

const root = fileURLToPath(new URL('..', import.meta.url))
const srcText = (p) => readFileSync(join(root, 'src', p), 'utf8')

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear() }
}
globalThis.localStorage = memory()
globalThis.sessionStorage = memory()

const listeners = {}
const joined = []
const toasts = []
const h = (globalThis.__staff = { api: {}, chimes: 0, joined, toasts, socket: { connected: true, on: (e, f) => { (listeners[e] ??= []).push(f) }, off() {}, emit() {} } })
const emit = (e, p) => (listeners[e] ?? []).forEach((f) => f(p))

const FAKES = {
  '@/lib/api': `export const api = new Proxy({}, { get: (_, area) => new Proxy({}, { get: (_, fn) => (...a) => globalThis.__staff.api[area + '.' + String(fn)](...a) }) }); export const errMsg = (e, d) => e?.message || d; export class ApiError extends Error {}`,
  '@/lib/socket': `const s = globalThis.__staff; export const socket = s.socket; export const getSocket = () => s.socket; export const joinKdsRoom = (x) => s.joined.push('kds:' + x); export const joinAdminRoom = (x) => s.joined.push('admin:' + x); export const refreshSocketAuth = () => {}`,
  '@/components/ui/toast': `const t = (m) => globalThis.__staff.toasts.push(m); export const toast = { info: t, error: t, success: t }`,
  '@/lib/sound': `export const playKitchenChime = () => { globalThis.__staff.chimes++ }; export const unlockAudio = async () => 'ready'; export const isAudioReady = () => true`,
}

let admin, kds, auth
before(async () => {
  const bundle = await rolldown({
    input: 'staff-entry',
    platform: 'node',
    logLevel: 'silent',
    resolve: { alias: { '@': join(root, 'src') } },
    plugins: [{
      name: 'staff-fakes',
      resolveId: (id) => (id === 'staff-entry' || FAKES[id] ? `\0${id}` : null),
      load: (id) => {
        if (id === '\0staff-entry') return `export { useAdminStore } from '@/stores/useAdminStore'; export { useKdsStore } from '@/stores/useKdsStore'; export { useAuthStore } from '@/stores/useAuthStore'`
        return FAKES[id.slice(1)] ?? null
      },
    }],
  })
  const { output } = await bundle.generate({ format: 'esm', codeSplitting: false })
  const dir = mkdtempSync(join(root, 'node_modules', '.staff-test-')) // inside the repo so nothing else can resolve differently
  const file = join(dir, 'stores.mjs')
  writeFileSync(file, output[0].code)
  try {
    const m = await import(file)
    admin = m.useAdminStore; kds = m.useKdsStore; auth = m.useAuthStore
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

const A = { id: 'rest-a', slug: 'baner', name: 'Baner', upiVpa: 'old@upi' }
const B = { id: 'rest-b', slug: 'kothrud', name: 'Kothrud', upiVpa: 'b@upi' }
const at = (s) => new Date(Date.UTC(2026, 11, 24, 10, 0, s)).toISOString()
const order = (id, rest, over = {}) => ({ id, restaurantId: rest.id, tableNumber: 'T01', orderType: 'DINE_IN', orderStatus: 'RECEIVED', paymentStatus: 'PENDING', totalAmount: 100, items: [{ name: 'Tea', quantity: 1, price: 100 }], createdAt: new Date().toISOString(), updatedAt: at(1), ...over })
const later = () => { let done; const p = new Promise((r) => { done = r }); return { p, done } }
const settle = () => new Promise((r) => setTimeout(r, 5))
const byOutlet = (map) => async (slug) => map[slug]
const ids = (list) => list.map((o) => o.id)

beforeEach(async () => {
  const rests = { baner: A, kothrud: B }
  const none = async () => []
  h.api = {
    'restaurants.get': async (slug) => ({ ...rests[slug] }),
    'tables.list': async (_id, slug) => [{ id: `${slug}-t1`, restaurantId: rests[slug].id, tableNumber: 'T01', status: 'VACANT' }],
    'menu.getPublic': async (slug) => ({ restaurant: rests[slug], categories: [{ id: `c-${slug}`, name: 'Food' }], items: [{ id: `m-${slug}`, name: 'Tea', price: 10, isAvailable: true, modifiers: [] }] }),
    'menu.getItems': none, 'orders.list': none, 'reports.today': async () => ({ netSales: 0, orders: 0 }),
    'tables.updateStatus': none,
  }
  auth.setState({ user: { id: 'u', role: 'SUPER_OWNER' }, outlets: [A, B], currentOutlet: A })
  admin.setState(admin.getInitialState(), true)
  kds.setState(kds.getInitialState(), true)
  toasts.length = 0; joined.length = 0; h.chimes = 0
  await admin.getState().fetchDashboardData('baner')
  await kds.getState().fetchTickets('baner')
  toasts.length = 0; joined.length = 0; h.chimes = 0
})
const switchTo = (o) => { auth.setState({ currentOutlet: o }); return admin.getState().fetchDashboardData(o.slug) }

describe('live changes reach the other screens', () => {
  it('an edited order shows its new items at once (the API sends { orderId, order })', () => {
    emit('order:new', order('o1', A))
    const edited = order('o1', A, { items: [{ name: 'Tea', quantity: 3, price: 100 }], totalAmount: 300, updatedAt: at(2) })
    emit('order:updated', { orderId: 'o1', order: edited })
    assert.equal(kds.getState().tickets[0].items[0].quantity, 3)
    assert.equal(admin.getState().activeOrders[0].totalAmount, 300)
  })
  it('an older version of the order never replaces a newer one', () => {
    emit('order:new', order('o1', A, { updatedAt: at(9), totalAmount: 900 }))
    emit('order:updated', { orderId: 'o1', order: order('o1', A, { updatedAt: at(2) }) })
    assert.equal(admin.getState().activeOrders[0].totalAmount, 900)
  })
  it('a list read before a change does not undo that change on the board', async () => {
    emit('order:new', order('o1', A))
    const slow = later()
    h.api['orders.list'] = () => slow.p
    const kitchen = kds.getState().resync('baner'); const console_ = admin.getState().resyncOrders('baner')
    emit('order:status', { orderId: 'o1', status: 'PREPARING', order: order('o1', A, { orderStatus: 'PREPARING', updatedAt: at(5) }) })
    slow.done([order('o1', A)]) // the snapshot from before the cook's tap
    await Promise.all([kitchen, console_])
    assert.equal(kds.getState().tickets[0].orderStatus, 'PREPARING')
    assert.equal(admin.getState().activeOrders[0].orderStatus, 'PREPARING')
  })
  it('an order placed while the first list is being read is not lost, on either screen', async () => {
    const slow = later()
    h.api['orders.list'] = () => slow.p
    const loads = [admin.getState().fetchDashboardData('baner'), kds.getState().fetchTickets('baner')]
    assert.ok(joined.includes('admin:baner') && joined.includes('kds:baner'), 'the live room is joined before the read')
    await settle()
    emit('order:new', order('late', A))
    slow.done([])
    await Promise.all(loads)
    assert.deepEqual(ids(admin.getState().activeOrders), ['late'])
    assert.deepEqual(ids(kds.getState().tickets), ['late'])
  })
  it('the console rings once for a ready order, and only joins its own feed', () => {
    emit('order:new', order('o1', A, { orderStatus: 'PREPARING' }))
    emit('order:status', { orderId: 'o1', status: 'READY', order: order('o1', A, { orderStatus: 'READY', updatedAt: at(3) }) })
    assert.equal(h.chimes, 1)
    assert.doesNotMatch(srcText('stores/useAdminStore.ts'), /joinKdsRoom/, 'the kitchen feed repeats every event')
  })
})

describe('switching outlet', () => {
  it('nothing of the previous outlet stays on screen while the next one loads', async () => {
    emit('order:new', order('a1', A))
    const slow = later()
    h.api['restaurants.get'] = async () => slow.p
    const load = switchTo(B)
    const s = admin.getState()
    assert.deepEqual([s.activeOrders, s.tables, s.menuItems, s.restaurant.id], [[], [], [], ''])
    slow.done(B); await load
    assert.equal(admin.getState().restaurant.id, 'rest-b')
  })
  it('a slow answer for the outlet that was left is dropped, and the new one still loads', async () => {
    const slow = later()
    const lists = { baner: slow.p, kothrud: Promise.resolve([order('b1', B)]) }
    h.api['orders.list'] = (slug) => lists[slug]
    const old = admin.getState().fetchDashboardData('baner')
    await settle()
    await switchTo(B)
    slow.done([order('a1', A)]); await old
    assert.deepEqual(ids(admin.getState().activeOrders), ['b1'])
    assert.equal(admin.getState().restaurant.id, 'rest-b')
  })
  it('a live event of the other outlet changes nothing and rings nothing', async () => {
    await switchTo(B)
    emit('order:new', order('a1', A))
    emit('order:status', { orderId: 'a1', status: 'READY', order: order('a1', A, { orderStatus: 'READY' }) })
    emit('table:status', { id: 'baner-t1', restaurantId: 'rest-a', tableNumber: 'T01', status: 'OCCUPIED' }) // both outlets have a T01
    const s = admin.getState()
    assert.deepEqual(s.activeOrders, [])
    assert.equal(s.tables[0].status, 'VACANT')
    assert.deepEqual([h.chimes, toasts], [0, []])
  })
  it('settings saved for one outlet are not written over the other one on screen', async () => {
    const slow = later()
    h.api['restaurants.updateSettings'] = () => slow.p
    const saving = admin.getState().updateSettings({ name: 'Baner 2' }, 'baner')
    await switchTo(B)
    slow.done({ ...A, name: 'Baner 2' }); await saving
    assert.equal(admin.getState().restaurant.name, 'Kothrud')
    assert.equal(auth.getState().outlets.find((o) => o.id === 'rest-a').name, 'Baner 2')
  })
})

describe('the console never shows or saves something wrong', () => {
  it('a walk-in order is listed once even when the live feed is faster than the reply', () => {
    const o = order('w1', A)
    emit('order:new', o)
    admin.getState().addOrder(o)
    assert.deepEqual(ids(admin.getState().activeOrders), ['w1'])
    assert.equal(admin.getState().todaySales.activeKotCount, 1)
  })
  it('a cancelled order does not keep its table occupied after a reload', async () => {
    h.api['orders.list'] = async () => [order('x', A, { orderStatus: 'CANCELLED', paymentStatus: 'FAILED' })]
    await admin.getState().fetchDashboardData('baner')
    assert.equal(admin.getState().tables[0].status, 'VACANT')
  })
  it('a failed refresh keeps the outlet, menu, tables and orders already loaded', async () => {
    emit('order:new', order('o1', A))
    const down = async () => { throw new Error('down') }
    for (const k of ['restaurants.get', 'menu.getPublic', 'tables.list', 'orders.list']) h.api[k] = down
    await admin.getState().fetchDashboardData('baner')
    const s = admin.getState()
    assert.deepEqual([s.restaurant.id, s.menuItems.length, s.categories.length, s.tables.length, s.activeOrders.length, s.ordersLoadFailed], ['rest-a', 1, 1, 1, 1, true])
  })
  it('a new UPI ID is what QR cards and bills use from then on, not the one from sign-in', async () => {
    h.api['restaurants.updateSettings'] = async (_s, body) => ({ ...A, ...body })
    await admin.getState().updateSettings({ upiVpa: 'new@okaxis' }, 'baner')
    assert.equal(auth.getState().currentOutlet.upiVpa, 'new@okaxis')
    assert.match(localStorage.getItem('pangat_outlets'), /new@okaxis/)
  })
  it('a dish the server refuses is reported to the form and leaves the menu as it was', async () => {
    const refuse = async () => { throw new Error('name taken') }
    h.api['menu.createItem'] = refuse; h.api['menu.updateItem'] = refuse
    const [tea] = admin.getState().menuItems
    await assert.rejects(admin.getState().addMenuItem({ ...tea, id: 'tmp' }), /name taken/)
    await assert.rejects(admin.getState().updateMenuItem({ ...tea, price: 999 }), /name taken/)
    assert.deepEqual(admin.getState().menuItems, [tea])
  })
})

describe('the pages use it safely', () => {
  it('a page starts afresh for another outlet, and settings are never edited on blank values', () => {
    assert.match(srcText('features/admin/AdminLayout.tsx'), /<Outlet key=\{currentOutlet\?\.id\} \/>/)
    assert.match(srcText('features/admin/pages/AdminSettingsPage.tsx'), /if \(outletId\) return <SettingsForm key=\{outletId\}/)
  })
  it('kitchen tickets on a tablet keep their full height and scroll, never squeezed on top of each other', () => {
    // a ticket is overflow-hidden, so plain auto rows in the screen-high grid shrink to fit and the tickets overlap
    const grid = srcText('features/kds/KDSPage.tsx').match(/className="[^"]*overflow-y-auto[^"]*md:grid[^"]*"/)
    assert.ok(grid, 'the tablet ticket grid')
    assert.match(grid[0], /md:auto-rows-max/)
  })
  it('the first tap on the kitchen screen is not lost: sound unlocks on the click, never on the press', async () => {
    // unlocking removes the "sound is off" banner and moves every button; between press and release that swallows the tap
    const armed = []
    globalThis.window = { addEventListener: (e) => armed.push(e), removeEventListener() {} }
    globalThis.document = { addEventListener() {}, removeEventListener() {} }
    try {
      const { armAudioUnlock } = await import('../src/lib/sound.ts')
      armAudioUnlock()()
    } finally { delete globalThis.window; delete globalThis.document }
    assert.ok(armed.includes('click'))
    assert.deepEqual(armed.filter((e) => /down|up|touch/.test(e) && e !== 'keydown'), [])
  })
  it('a refund re-reads the past orders, so the same order does not look refundable in full again', () => {
    const page = srcText('features/admin/pages/AdminOrdersPage.tsx')
    assert.match(page.slice(page.indexOf('await processRefund(')), /^[\s\S]{0,700}fetchArchivedOrders\(\)/)
  })
})

// The live handlers of the kitchen and admin screens, fed with the exact event payloads the API sends (order:updated is { orderId, order }).
// The real stores are loaded through Vite (they use the @/ alias); only the socket is replaced.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createServer } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const handlers = new Map()
let vite, useKdsStore, useAdminStore

before(async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
  globalThis.__testSocket = { on: (e, f) => handlers.set(e, [...(handlers.get(e) ?? []), f]), off() {}, emit() {}, connected: true, io: { on() {} } }
  vite = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      alias: [
        { find: '@/lib/socket', replacement: 'virtual:test-socket' },
        { find: '@', replacement: path.join(root, 'src') },
      ],
    },
    plugins: [
      {
        name: 'test-socket',
        resolveId: (id) => (id === 'virtual:test-socket' ? id : undefined),
        load: (id) =>
          id === 'virtual:test-socket'
            ? 'export const getSocket = () => globalThis.__testSocket; export const joinKdsRoom = () => {}; export const joinAdminRoom = () => {}; export const joinOrderRoom = () => {}; export const disconnectSocket = () => {}; export const leaveRooms = () => {}; export const resetSocket = () => {}; export const reconnectSocket = () => {}'
            : undefined,
      },
    ],
  })
  ;({ useKdsStore } = await vite.ssrLoadModule('/src/stores/useKdsStore.ts'))
  ;({ useAdminStore } = await vite.ssrLoadModule('/src/stores/useAdminStore.ts'))
  useKdsStore.getState().initSocketSync('cafe')
  useAdminStore.getState().initSocketSync('cafe')
})
after(() => vite?.close())

const emit = (event, payload) => (handlers.get(event) ?? []).forEach((f) => f(structuredClone(payload)))
const order = (over = {}) => ({
  id: 'ORD-1', orderStatus: 'PREPARING', paymentStatus: 'PENDING', paymentMethod: 'PAY_AT_COUNTER', orderType: 'DINE_IN', tableNumber: 'T01', totalAmount: 100,
  createdAt: '2026-12-24T10:00:00Z', updatedAt: '2026-12-24T10:00:00Z', items: [{ id: 'i1', name: 'Poha', quantity: 1 }], ...over,
})

describe('live order edits', () => {
  it('a steward changes the items: the kitchen ticket and the admin order show the new items at once', () => {
    useKdsStore.setState({ tickets: [order()] })
    useAdminStore.setState({ activeOrders: [order()], tables: [] })
    const edited = order({ updatedAt: '2026-12-24T10:01:00Z', totalAmount: 300, items: [{ id: 'i2', name: 'Misal', quantity: 3 }] })
    emit('order:updated', { orderId: 'ORD-1', order: edited })
    assert.deepEqual(useKdsStore.getState().tickets[0].items.map((i) => [i.name, i.quantity]), [['Misal', 3]])
    assert.deepEqual(useAdminStore.getState().activeOrders[0].items.map((i) => [i.name, i.quantity]), [['Misal', 3]])
    assert.equal(useAdminStore.getState().activeOrders[0].totalAmount, 300)
  })

  it('an edit older than what the kitchen already shows is ignored, and another order is left alone', () => {
    useKdsStore.setState({ tickets: [order({ updatedAt: '2026-12-24T10:05:00Z' }), order({ id: 'ORD-2' })] })
    emit('order:updated', { orderId: 'ORD-1', order: order({ updatedAt: '2026-12-24T10:01:00Z', items: [{ id: 'x', name: 'Old', quantity: 9 }] }) })
    assert.deepEqual(useKdsStore.getState().tickets.map((t) => t.items[0].name), ['Poha', 'Poha'])
  })

  it('a paid order shows how it was really paid, and a cancelled order on the table does not keep the table busy', () => {
    useAdminStore.setState({
      activeOrders: [order({ orderStatus: 'COMPLETED', paymentMethod: 'ONLINE' }), order({ id: 'ORD-9', orderStatus: 'CANCELLED', paymentStatus: 'FAILED' })],
      tables: [{ id: 't1', tableNumber: 'T01', status: 'VACANT' }],
    })
    emit('order:paid', { orderId: 'ORD-1', paymentStatus: 'PAID', order: order({ orderStatus: 'COMPLETED', paymentStatus: 'PAID', paymentMethod: 'PAY_AT_COUNTER' }) })
    const s = useAdminStore.getState()
    assert.equal(s.activeOrders[0].paymentStatus, 'PAID')
    assert.equal(s.activeOrders[0].paymentMethod, 'PAY_AT_COUNTER')
    assert.equal(s.tables[0].status, 'VACANT')
  })
})

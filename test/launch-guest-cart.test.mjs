import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')

/** One phone: its saved data is shared by every page load; `loadPage` is a tab opened (or reloaded) on it. */
let saved, storageListeners, server
globalThis.localStorage = {
  getItem: (k) => saved.get(k) ?? null,
  setItem: (k, v) => void saved.set(k, String(v)),
  removeItem: (k) => void saved.delete(k),
}
globalThis.window = { addEventListener: (type, fn) => { if (type === 'storage') storageListeners.push(fn) }, localStorage: globalThis.localStorage }

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
})
after(() => server.close())
beforeEach(() => { saved = new Map(); storageListeners = [] })

async function loadPage(module) {
  server.moduleGraph.invalidateAll()
  return server.ssrLoadModule(module)
}
const loadCart = async () => (await loadPage('/src/stores/useCartStore.ts')).useCartStore
const dish = (id, price = 45) => ({ menuItemId: id, name: id, price, quantity: 1, selectedModifiers: [], notes: '', isVeg: true })
const ids = (store) => store.getState().entries.map((e) => e.menuItemId)

describe('retrying an order after a reload never orders twice', () => {
  const order = { items: ['poha', 2], phone: '9876500012' }

  it('reuses the key of an unanswered order after a reload, and stores no guest details', async () => {
    const key = (await loadPage('/src/lib/idempotency.ts')).keyFor('order:cafe', order, { persist: true })
    const again = await loadPage('/src/lib/idempotency.ts')
    assert.equal(again.keyFor('order:cafe', order, { persist: true }), key)
    assert.ok(![...saved.values()].join().includes('9876500012'))
  })
  it('gives an edited cart, another outlet, and the next order after a success a new key', async () => {
    const key = (await loadPage('/src/lib/idempotency.ts')).keyFor('order:cafe', order, { persist: true })
    const page = await loadPage('/src/lib/idempotency.ts')
    assert.notEqual(page.keyFor('order:cafe', { ...order, items: ['poha', 3] }, { persist: true }), key)
    assert.notEqual(page.keyFor('order:other', order, { persist: true }), key)
    const second = page.keyFor('order:cafe', order, { persist: true })
    page.releaseKey('order:cafe')
    assert.notEqual((await loadPage('/src/lib/idempotency.ts')).keyFor('order:cafe', order, { persist: true }), second)
  })
  it('treats the same dishes much later as a new round', async (t) => {
    const key = (await loadPage('/src/lib/idempotency.ts')).keyFor('order:cafe', order, { persist: true })
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31 * 60_000 })
    assert.notEqual((await loadPage('/src/lib/idempotency.ts')).keyFor('order:cafe', order, { persist: true }), key)
  })
  it('keeps staff keys (refunds, walk-in orders) in memory only', async () => {
    ;(await loadPage('/src/lib/idempotency.ts')).keyFor('refund:1', { amount: 10 })
    assert.equal(saved.size, 0)
  })
})

describe('each restaurant keeps its own cart', () => {
  it('looking at another menu neither shows nor empties the first cart, also after a reload', async () => {
    let cart = await loadCart()
    cart.getState().openOutlet('a')
    cart.getState().addItem(dish('a-poha'))
    cart.getState().openOutlet('b')
    assert.deepEqual(ids(cart), [])
    assert.equal(cart.getState().pruneMissing(['b-chai']), 0)
    cart.getState().addItem(dish('b-chai'))
    cart = await loadCart()
    cart.getState().openOutlet('a')
    assert.deepEqual(ids(cart), ['a-poha'])
    cart.getState().clearCart()
    cart.getState().openOutlet('b')
    assert.deepEqual(ids(cart), ['b-chai'])
  })
  it('hands a cart saved by the previous version to the menu being opened', async () => {
    saved.set('pangat_diner_cart', JSON.stringify({ state: { entries: [{ ...dish('old'), _localId: 'x' }], dietaryFilter: 'ALL' }, version: 0 }))
    const cart = await loadCart()
    cart.getState().openOutlet('a')
    assert.deepEqual(ids(cart), ['old'])
  })
  it('an order placed in one tab empties the same cart in another tab', async () => {
    const tab1 = await loadCart()
    storageListeners = []
    const tab2 = await loadCart()
    const [toTab2] = storageListeners
    const tell = () => toTab2({ key: 'pangat_diner_cart', newValue: saved.get('pangat_diner_cart') })
    tab1.getState().openOutlet('a')
    tab2.getState().openOutlet('a')
    tab1.getState().addItem(dish('poha'))
    tell()
    assert.deepEqual(ids(tab2), ['poha'])
    tab1.getState().clearCart()
    tell()
    assert.deepEqual(ids(tab2), [])
  })
})

describe('the guest agrees to the price they pay, and a dead connection ends', () => {
  it('checkout sends the total on its button, outside the retry key', () => {
    assert.match(read('features/diner/components/CheckoutDrawer.tsx'), /expectedTotal: finalTotal/)
    const page = read('features/diner/DinerMenuPage.tsx')
    assert.match(page, /const \{ expectedTotal, \.\.\.request \} = data/)
    assert.match(page, /keyFor\(idemScope, \{ data: request, items, finalTableNumber \}, \{ persist: true \}\)/)
  })
  it('placing an order and loading the menu have a time limit', () => {
    const api = read('lib/api.ts')
    assert.match(api, /menu\/public\/\$\{encodeURIComponent\(restaurantSlug\)\}`, \{[^\n]*timeout: 60_000/)
    assert.match(api, /'X-Idempotency-Key': idempotencyKey,[\s\S]{0,250}timeout: 45_000/)
  })
})

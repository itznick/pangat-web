import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { refusedCurrentSession } from '../src/lib/session.ts'
import { canCloseAsServed, canHandOver } from '../src/lib/orderStage.ts'
import { inr } from '../src/lib/money.ts'
import { pageTitle } from '../src/lib/pageTitle.ts'

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

describe('a late 401 from an old token does not sign anyone out', () => {
  it('counts only a refusal of the token in use now', () => {
    assert.equal(refusedCurrentSession('Bearer new', 'new'), true)
    assert.equal(refusedCurrentSession('Bearer old', 'new'), false)
    assert.equal(refusedCurrentSession(undefined, 'new'), false)
    assert.equal(refusedCurrentSession('Bearer null', null), false)
  })
  it('is what the API client asks before it ends the session', () => assert.match(src('lib/api.ts'), /refusedCurrentSession\(/))
})

describe('nobody is offered an order step the API refuses', () => {
  it('the kitchen cannot hand over; service and managers can', () => {
    assert.equal(canHandOver('CHEF'), false)
    assert.equal(canHandOver('CASHIER'), false)
    for (const r of ['STEWARD', 'STORE_MANAGER', 'SUPER_OWNER', 'PLATFORM_SUPER_ADMIN']) assert.equal(canHandOver(r), true, r)
  })
  it('only a ready, settled, non-delivery order can be closed as served', () => {
    const o = (orderStatus, orderType = 'DINE_IN', paymentStatus = 'PAID') => ({ orderStatus, orderType, paymentStatus })
    assert.equal(canCloseAsServed(o('READY')), true)
    assert.equal(canCloseAsServed(o('READY', 'TAKEAWAY', 'PARTIALLY_REFUNDED')), true)
    for (const bad of [o('RECEIVED'), o('PREPARING'), o('READY', 'DELIVERY'), o('DISPATCHED', 'DELIVERY'), o('READY', 'DINE_IN', 'PENDING'), o('READY', 'DINE_IN', 'FAILED')]) assert.equal(canCloseAsServed(bad), false, JSON.stringify(bad))
  })
})

describe('open tickets cannot fall off a busy board', () => {
  it('the kitchen asks for open orders, so closed ones never use up the page of 100', () => {
    const calls = src('stores/useKdsStore.ts').match(/api\.orders\.list\([^)]*\)[^)]*\)/g)
    assert.equal(calls.length, 2)
    for (const c of calls) assert.match(c, /status: 'OPEN'/)
  })
  it('the console reads orders the same way on load and after a reconnect', () => {
    const store = src('stores/useAdminStore.ts')
    assert.equal(store.match(/api\.orders\.list\(/g).length, 1, 'one place reads orders')
    assert.equal(store.match(/readOrders\(target/g).length, 2, 'load and reconnect both use it')
    assert.match(store, /status: 'OPEN'/)
  })
})

describe('an order never goes to a table the guest did not give', () => {
  it('has no default table', () => assert.doesNotMatch(src('features/diner/DinerMenuPage.tsx'), /tableId \|\| "01"/))
})

describe('money on screen', () => {
  it('shows whole rupees plainly and anything else with two decimals, in Indian grouping', () => {
    assert.equal(inr(913.5), '₹913.50')
    assert.equal(inr(124500), '₹1,24,500')
    assert.equal(inr('44.42'), '₹44.42')
    assert.equal(inr(0.1 + 0.2), '₹0.30')
    assert.equal(inr(-50), '-₹50')
    for (const nothing of [null, undefined, 0, NaN]) assert.equal(inr(nothing), '₹0')
  })
})

describe('each page names its browser tab', () => {
  it('tells the open tabs apart', () => {
    assert.equal(pageTitle('/admin/orders'), 'Orders | Pangat')
    assert.equal(pageTitle('/admin/orders/'), 'Orders | Pangat')
    assert.equal(pageTitle('/kds/fc-road'), 'Kitchen display | Pangat')
    assert.equal(pageTitle('/super-admin'), 'Overview | Pangat control centre')
    assert.equal(pageTitle('/login'), 'Sign in | Pangat')
    assert.match(pageTitle('/'), /QR table ordering/)
  })
})

describe('two logos on one page do not blank each other', () => {
  it('uses flat colours, or ids of its own per copy (a hidden copy used to blank the visible one)', () => {
    const logo = src('components/ui/PangatLogo.tsx')
    assert.ok(!/\bid=|url\(#/.test(logo) || /useId\(\)/.test(logo))
  })
})

// Outlets that only take orders on the premises (T-geofence): reading the position, reading the owner's coordinates, and the page headers that allow it.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { distanceMeters, locate, parseCoordinates } from '../src/lib/geolocation.ts'
import { changedOps, checksShownTotal, geofencePoint, needsLocation, resolveOps } from '../src/features/admin/settings/operations.ts'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** A phone that answers with `steps`: [delayMs, accuracy | errorCode as { code }] */
function phone(steps) {
  const cleared = []
  return {
    cleared,
    geolocation: {
      watchPosition(ok, bad) {
        for (const [ms, r] of steps) {
          const fire = () => (typeof r === 'number' ? ok({ coords: { latitude: 18.5, longitude: 73.8, accuracy: r } }) : bad(r))
          if (ms === 0) fire(); else setTimeout(fire, ms)
        }
        return 7
      },
      clearWatch: (id) => cleared.push(id),
    },
  }
}

describe('Reading the guest position', () => {
  it('waits for a better reading than the first rough one', async () => {
    const p = phone([[1, 900], [10, 40], [15, 12], [60, 5]])
    const r = await locate({ geolocation: p.geolocation, settleMs: 200 })
    assert.equal(r.accuracyMeters, 12)
    assert.deepEqual(p.cleared, [7], 'the GPS is switched off again')
  })
  it('settles for the best reading when GPS never gets good', async () => {
    assert.equal((await locate({ geolocation: phone([[1, 90], [5, 60], [8, 75]]).geolocation, settleMs: 40 })).accuracyMeters, 60)
  })
  it('keeps a reading when a later one fails', async () => {
    assert.equal((await locate({ geolocation: phone([[1, 80], [5, { code: 3 }]]).geolocation, settleMs: 40 })).accuracyMeters, 80)
  })
  it('an instant answer still switches the GPS off', async () => {
    const p = phone([[0, 5]])
    assert.equal((await locate({ geolocation: p.geolocation })).accuracyMeters, 5)
    assert.deepEqual(p.cleared, [7])
  })
  it('explains a refusal, a missing position and an unsupported browser differently, always naming the staff', async () => {
    const kind = (g) => locate({ geolocation: g }).then(() => assert.fail(), (e) => { assert.match(e.message, /staff/); return e.kind })
    assert.equal(await kind(phone([[1, { code: 1 }]]).geolocation), 'denied')
    assert.equal(await kind(phone([[1, { code: 2 }]]).geolocation), 'unavailable')
    assert.equal(await kind(null), 'unsupported')
  })
  it('settles once only', async () => {
    const p = phone([[1, 10], [3, 8], [5, { code: 1 }]])
    await locate({ geolocation: p.geolocation }); await wait(15)
    assert.equal(p.cleared.length, 1)
  })
})

describe('Reading the owner’s coordinates', () => {
  it('accepts what Google Maps copies', () => {
    const want = { latitude: 18.536208, longitude: 73.893974 }
    for (const t of ['18.536208, 73.893974', ' 18.536208,73.893974 ', '(18.536208, 73.893974)', '18.536208 73.893974', 'https://www.google.com/maps?q=18.536208,73.893974', 'https://www.google.com/maps/search/?api=1&query=18.536208%2C73.893974', 'https://www.google.com/maps/@18.536208,73.893974,17z']) assert.deepEqual(parseCoordinates(t), want, t)
  })
  it('uses the place’s pin, not the middle of the map on screen', () => {
    assert.deepEqual(parseCoordinates('https://www.google.com/maps/place/Cafe/@18.5000,73.8000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d18.536208!4d73.893974!16s'), { latitude: 18.536208, longitude: 73.893974 })
  })
  it('refuses anything else', () => {
    for (const t of ['', 'Koregaon Park', '18.5', '118.5, 73.8', '18.5, 273.8', '0, 0', 'https://maps.app.goo.gl/abc123', '%E0%A4%A']) assert.equal(parseCoordinates(t), null, t)
  })
  it('measures distance', () => {
    assert.ok(Math.abs(distanceMeters({ latitude: 18, longitude: 73 }, { latitude: 18.001, longitude: 73 }) - 111.2) < 0.5)
  })
})

describe('When the position is needed', () => {
  const on = { geofence: { enabled: true, radiusMeters: 100, includeTakeaway: true } }
  it('follows the same rule as the API', () => {
    assert.equal(needsLocation(null, 'DINE_IN'), false)
    assert.equal(needsLocation(on, 'DINE_IN'), true)
    assert.equal(needsLocation(on, 'TAKEAWAY'), true)
    assert.equal(needsLocation({ geofence: { ...on.geofence, includeTakeaway: false } }, 'TAKEAWAY'), false)
    assert.equal(needsLocation(on, 'DELIVERY'), false)
  })
  it('older outlets resolve to off, with no point', () => {
    const g = resolveOps({ avgPrepMinutes: 10 }).geofence
    assert.equal(g.enabled, false); assert.equal(geofencePoint(g), null)
  })
})

describe('Production page', () => {
  it('the site headers let our own pages, and nobody else’s, read the location', () => {
    assert.match(read('netlify.toml'), /geolocation=\(self\)/)
  })
  it('the privacy policy says when location is used', () => {
    const p = read('src/features/legal/PrivacyPage.tsx')
    assert.match(p, /Your location, only at some restaurants/)
    assert.doesNotMatch(p, /contacts, location/)
  })
})

describe('Small things guests and owners see', () => {
  it('checkout speaks to guests in plain words, not kitchen or shop-system terms', () => {
    const co = read('src/features/diner/components/CheckoutDrawer.tsx')
    assert.doesNotMatch(co, /Fire to Kitchen|Firing order|Fulfillment|fulfillment option|Submission Failed|seamless/)
    assert.doesNotMatch(read('src/features/diner/DinerMenuPage.tsx'), /fire order/)
  })
  it('switch knobs are white in light mode too (plain bg-white becomes ink there)', () => {
    for (const f of ['features/admin/settings/parts.tsx', 'features/admin/components/qr/QrKitModal.tsx', 'components/ui/switch.tsx']) assert.doesNotMatch(read(`src/${f}`), /rounded-full bg-white shadow/, f)
  })
})

describe('The web app and the API are deployed separately: the new web app must work with the previous API', () => {
  it('sends the total the guest saw only to an API that knows the field (it refuses unknown ones)', () => {
    assert.equal(checksShownTotal({ acceptingOrders: true }), false) // the previous API never mentions the ordering area
    assert.equal(checksShownTotal(null), false)
    assert.equal(checksShownTotal({ geofence: { enabled: false, radiusMeters: 100, includeTakeaway: true } }), true)
  })

  it('sends the ordering area only when the owner changed it; the API keeps what is left out', () => {
    const ops = resolveOps({ acceptingOrders: true })
    assert.equal('geofence' in changedOps({ ...ops, acceptingOrders: false }, { acceptingOrders: true }), false)
    assert.equal(changedOps({ ...ops, acceptingOrders: false }, null).acceptingOrders, false)
    const on = { enabled: true, latitude: 18.5, longitude: 73.8, radiusMeters: 100, includeTakeaway: true }
    assert.deepEqual(changedOps({ ...ops, geofence: on }, null).geofence, on)
    assert.deepEqual(changedOps({ ...ops, geofence: { ...on, enabled: false } }, { geofence: on }).geofence.enabled, false) // switching it off is a change
  })
})

// Reads the guest's position for outlets that only take orders on the premises. The API makes the decision (restaurants/geofence.ts there);
// this file only gets the best reading the phone can give in a few seconds and explains, in plain words, why it could not.

export interface GuestLocation {
  latitude: number
  longitude: number
  accuracyMeters: number
}

export class LocationError extends Error {
  readonly kind: "unsupported" | "denied" | "unavailable"
  constructor(kind: LocationError["kind"], message: string) {
    super(message)
    this.name = "LocationError"
    this.kind = kind
  }
}

const ASK_STAFF = "or ask a staff member to take your order."
const MESSAGES: Record<LocationError["kind"], string> = {
  unsupported: `This browser can’t share your location. Open the menu in Chrome or Safari, ${ASK_STAFF}`,
  denied: `Location access is blocked, so we can’t check that you’re at the restaurant. Allow location for this site in your browser settings and try again, ${ASK_STAFF}`,
  unavailable: `We couldn’t find your location. Turn on location (GPS) on your phone and try again, ${ASK_STAFF}`,
}
const fail = (kind: LocationError["kind"]) => new LocationError(kind, MESSAGES[kind])

interface Options {
  /** Stop as soon as a reading is this good */
  goodEnoughMeters?: number
  /** After the first reading, how long to wait for a better one */
  settleMs?: number
  /** Give up when there is no reading at all. Starts once permission is given, as the browser prompt can stay open for a while */
  timeoutMs?: number
  geolocation?: Pick<Geolocation, "watchPosition" | "clearWatch">
}

/**
 * The first reading a phone gives is often a rough network one, hundreds of metres off; GPS follows a few seconds later. So keep listening
 * for a short while and use the most accurate reading, instead of refusing a genuine guest on the first one.
 */
export function locate({ goodEnoughMeters = 30, settleMs = 6000, timeoutMs = 15000, geolocation = globalThis.navigator?.geolocation }: Options = {}): Promise<GuestLocation> {
  if (!geolocation || globalThis.isSecureContext === false) return Promise.reject(fail("unsupported"))
  return new Promise((resolve, reject) => {
    let best: GuestLocation | null = null
    let done = false
    let settle: ReturnType<typeof setTimeout> | undefined
    // The browser may never answer (a dismissed prompt on some phones), so there is always an outer limit
    const giveUp = setTimeout(() => finish(fail("unavailable")), timeoutMs + 45_000)
    // assigned once, but `finish` can run before it is known (an instant answer), hence the check at the end
    // eslint-disable-next-line prefer-const
    let watch: number | undefined

    const finish = (error?: LocationError) => {
      if (done) return
      done = true
      clearTimeout(settle)
      clearTimeout(giveUp)
      if (watch !== undefined) geolocation.clearWatch(watch)
      if (best) resolve(best)
      else reject(error ?? fail("unavailable"))
    }

    watch = geolocation.watchPosition(
      ({ coords }) => {
        if (!best || coords.accuracy < best.accuracyMeters) best = { latitude: coords.latitude, longitude: coords.longitude, accuracyMeters: coords.accuracy }
        if (best.accuracyMeters <= goodEnoughMeters) finish()
        else settle ??= setTimeout(() => finish(), settleMs)
      },
      // A later failure never throws away a reading already in hand
      (e) => finish(fail(e.code === 1 ? "denied" : "unavailable")),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    )
    if (done) geolocation.clearWatch(watch) // answered before the id was known
  })
}

/** Great-circle distance in metres (same formula as the API), for the owner's own "check from here" only. */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * "18.5362, 73.8939" as copied from Google Maps, or a full Google Maps link. In a link the place's own pin (!3d..!4d..) wins over the
 * "@" part, which is only the middle of the map on screen and can be streets away.
 */
export function parseCoordinates(text: string): { latitude: number; longitude: number } | null {
  let t = text.trim()
  try { t = decodeURIComponent(t) } catch { /* not encoded */ }
  const N = "(-?\\d{1,3}(?:\\.\\d+)?)"
  const m =
    t.match(new RegExp(`!3d${N}!4d${N}`)) ??
    t.match(new RegExp(`[?&](?:q|query|ll|destination)=(?:loc:)?${N},\\s*\\+?${N}`)) ??
    t.match(new RegExp(`@${N},${N}`)) ??
    t.match(new RegExp(`^\\(?${N}\\s*[,\\s]\\s*${N}\\)?$`))
  if (!m) return null
  const latitude = Number(m[1])
  const longitude = Number(m[2])
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return null
  return { latitude, longitude }
}

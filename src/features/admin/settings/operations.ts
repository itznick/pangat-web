import type { DayKey, DayHours, OrderType, OutletGeofence, OutletOperations } from "@/types/domain"

export const DAY_ORDER: { key: DayKey; label: string; short: string }[] = [
  { key: "mon", label: "Monday", short: "Mon" },
  { key: "tue", label: "Tuesday", short: "Tue" },
  { key: "wed", label: "Wednesday", short: "Wed" },
  { key: "thu", label: "Thursday", short: "Thu" },
  { key: "fri", label: "Friday", short: "Fri" },
  { key: "sat", label: "Saturday", short: "Sat" },
  { key: "sun", label: "Sunday", short: "Sun" },
]

const day = (): DayHours => ({ closed: false, open: "09:00", close: "23:00" })

export const DEFAULT_OPS: OutletOperations = {
  acceptingOrders: true,
  pausedMessage: "",
  enforceHours: false,
  hours: { mon: day(), tue: day(), wed: day(), thu: day(), fri: day(), sat: day(), sun: day() },
  orderTypes: { dineIn: true, takeaway: true, delivery: true },
  payments: { upi: true, payAtCounter: true, cod: true, online: false },
  avgPrepMinutes: 15,
  receiptFooter: "",
  stewardCanSettle: false,
  delivery: { feeRupees: 30, minOrderRupees: 0 },
  geofence: { enabled: false, latitude: null, longitude: null, radiusMeters: 100, includeTakeaway: true },
}

/** Fill missing keys so older outlets (null / partial JSON) behave like the defaults. */
export function resolveOps(raw?: Partial<OutletOperations> | null): OutletOperations {
  const r = raw ?? {}
  const hours = {} as OutletOperations["hours"]
  for (const { key } of DAY_ORDER) hours[key] = { ...DEFAULT_OPS.hours[key], ...(r.hours?.[key] ?? {}) }
  return {
    ...DEFAULT_OPS,
    ...r,
    hours,
    orderTypes: { ...DEFAULT_OPS.orderTypes, ...(r.orderTypes ?? {}) },
    payments: { ...DEFAULT_OPS.payments, ...(r.payments ?? {}) },
    delivery: { ...DEFAULT_OPS.delivery, ...(r.delivery ?? {}) },
    geofence: { ...DEFAULT_OPS.geofence, ...(r.geofence ?? {}) },
  }
}

/** Limits the API accepts */
export const GEOFENCE_RADIUS = { min: 30, max: 2000 }

export const geofencePoint = (g: OutletGeofence) => (g.latitude !== null && g.longitude !== null ? { latitude: g.latitude, longitude: g.longitude } : null)

/** Must the guest's position go with this order? Same rule as the API, which has the final say. */
export const needsLocation = (raw: Partial<OutletOperations> | null | undefined, type: OrderType): boolean => {
  const g = resolveOps(raw).geofence
  return g.enabled && (type === "DINE_IN" || (type === "TAKEAWAY" && g.includeTakeaway))
}

/**
 * The web app and the API go live separately, and the API refuses fields it does not know. An API that has the ordering area also compares
 * the total the guest was shown; the one before it does neither, and must still get an order it can take.
 */
export const checksShownTotal = (raw: Partial<OutletOperations> | null | undefined): boolean => Boolean(raw?.geofence)

/** What Settings saves: the ordering area goes along only when it was changed (the API keeps what is left out), for the same reason. */
export const changedOps = (ops: OutletOperations, saved: Partial<OutletOperations> | null | undefined): Partial<OutletOperations> => {
  const { geofence, ...rest } = ops
  const before = resolveOps(saved).geofence
  const same = (Object.keys(before) as (keyof OutletGeofence)[]).every((k) => before[k] === geofence[k])
  return same ? rest : ops
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

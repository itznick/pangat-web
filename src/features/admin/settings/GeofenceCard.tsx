import * as React from "react"
import { ExternalLink, Loader2, LocateFixed, Ruler } from "lucide-react"
import type { OutletGeofence } from "@/types/domain"
import { LocationError, distanceMeters, locate, parseCoordinates } from "@/lib/geolocation"
import { GEOFENCE_RADIUS, geofencePoint } from "./operations"
import { Card, Field, Input, Switch } from "./parts"

const show = (g: OutletGeofence) => {
  const p = geofencePoint(g)
  return p ? `${p.latitude}, ${p.longitude}` : ""
}
const round = (n: number) => Math.round(n * 1e6) / 1e6 // about 10 cm

/** "Only accept orders at the restaurant": where the outlet is and how close a guest must be. The API enforces it. */
export function GeofenceCard({ value, onChange, delivery, error }: { value: OutletGeofence; onChange: (patch: Partial<OutletGeofence>) => void; delivery: boolean; error?: string }) {
  const point = geofencePoint(value)
  const [text, setText] = React.useState(() => show(value))
  const [seen, setSeen] = React.useState(() => show(value))
  const [busy, setBusy] = React.useState<"set" | "check" | null>(null)
  const [note, setNote] = React.useState<{ tone: "good" | "warn"; text: string } | null>(null)

  if (seen !== show(value)) {
    // the point changed from outside (discard, another outlet): show it
    setSeen(show(value))
    setText(show(value))
  }

  const setPoint = (p: { latitude: number; longitude: number } | null) => {
    setSeen(p ? `${p.latitude}, ${p.longitude}` : "")
    onChange({ latitude: p?.latitude ?? null, longitude: p?.longitude ?? null })
  }

  const read = async (what: "set" | "check") => {
    setBusy(what)
    setNote(null)
    try {
      const here = await locate({ settleMs: 10000, goodEnoughMeters: 15 })
      const error = Math.round(here.accuracyMeters)
      if (what === "set") {
        const p = { latitude: round(here.latitude), longitude: round(here.longitude) }
        setText(`${p.latitude}, ${p.longitude}`)
        setPoint(p)
        setNote(error <= 50
          ? { tone: "good", text: `Location read to within ${error} m. Check it on the map, then save.` }
          : { tone: "warn", text: `This device only knows its location to within ${error} m. Check it on the map; a phone near the entrance, or coordinates copied from Google Maps, will be more exact.` })
      } else if (point) {
        const d = Math.round(distanceMeters(point, here))
        const inside = here.accuracyMeters <= 500 && d <= value.radiusMeters + Math.min(error, 100)
        setNote({ tone: inside ? "good" : "warn", text: `You are about ${d} m from the saved point (give or take ${error} m). A guest standing here ${inside ? "could" : "could not"} order.` })
      }
    } catch (e) {
      setNote({ tone: "warn", text: e instanceof LocationError && e.kind === "denied" ? "Location access is blocked for this site. Allow it in your browser settings, or paste the coordinates from Google Maps." : "This device could not find its location. Paste the coordinates from Google Maps instead." })
    } finally {
      setBusy(null)
    }
  }

  const button = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-[13.5px] text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"

  return (
    <Card title="Ordering area" desc="Stop fake orders from a photo of your table QR code: guests must be at your restaurant to place an order." error={error}>
      <Switch
        checked={value.enabled}
        onChange={(v) => onChange({ enabled: v })}
        label="Only accept orders at the restaurant"
        desc={value.enabled ? "A guest’s phone is asked for its location when they place an order. We use it for that check only and never store it." : "Anyone with a link to your menu can place an order, from anywhere."}
      />
      {value.enabled && (
        <>
          <Field label="Restaurant location" hint="In Google Maps, press and hold (or right-click) on your restaurant and copy the numbers. A full Google Maps link works too.">
            <Input
              value={text}
              placeholder="18.536208, 73.893974"
              aria-invalid={Boolean(text.trim()) && !parseCoordinates(text)}
              onChange={(v) => {
                setText(v)
                setNote(null)
                setPoint(parseCoordinates(v))
              }}
            />
          </Field>
          {text.trim() && !parseCoordinates(text) && <p role="alert" className="!mt-2 text-xs text-rose-300">We couldn’t read a location from that. Short links don’t contain it: open the link and copy the numbers, like 18.536208, 73.893974.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy !== null} onClick={() => void read("set")}>
              {busy === "set" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4 text-emerald-400" />} I’m at the restaurant: use my location
            </button>
            {point && (
              <>
                <a className={button} href={`https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-4 w-4 text-emerald-400" /> Check on the map
                </a>
                <button type="button" className={button} disabled={busy !== null} onClick={() => void read("check")}>
                  {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ruler className="h-4 w-4 text-emerald-400" />} Could I order from here?
                </button>
              </>
            )}
          </div>
          {note && <p role="status" className={note.tone === "good" ? "text-[13px] text-emerald-300" : "text-[13px] text-amber-200"}>{note.text}</p>}
          <Field label="How close guests must be" hint="100 m suits most restaurants. Phones indoors can be 20 to 80 m off, and we allow for that error, so avoid going very low.">
            <div className="flex items-center gap-2">
              <Input value={value.radiusMeters ? String(value.radiusMeters) : ""} onChange={(v) => onChange({ radiusMeters: Number(v.replace(/\D/g, "").slice(0, 5)) || 0 })} inputMode="numeric" aria-label="How close guests must be, in metres" className="!w-24 text-center" />
              <span className="text-sm text-zinc-500">metres ({GEOFENCE_RADIUS.min} to {GEOFENCE_RADIUS.max.toLocaleString("en-IN")})</span>
            </div>
          </Field>
          <Switch
            checked={value.includeTakeaway}
            onChange={(v) => onChange({ includeTakeaway: v })}
            label="Check takeaway orders too"
            desc={value.includeTakeaway ? "Guests order takeaway at the restaurant." : "Guests can order takeaway ahead from anywhere, so a fake takeaway order is possible."}
          />
          {delivery && <p className="rounded-lg border border-amber-300/20 bg-amber-300/[0.07] px-3 py-2 text-[13px] text-amber-200">Delivery is on, and delivery orders are not checked because they always come from elsewhere. If you don’t deliver, switch it off under Order types &amp; payments.</p>}
          <p className="text-[13px] leading-relaxed text-zinc-500">Your staff can always take an order from the console for a guest whose phone can’t share its location.</p>
        </>
      )}
    </Card>
  )
}

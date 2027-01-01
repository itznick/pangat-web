import * as React from "react"
import { Armchair, Banknote, Eye, History, KeyRound, LogIn, PackageX, Settings2, ShieldAlert, Store, Tag, Undo2, Users, UtensilsCrossed, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ToneShape, type StatusTone } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { useAuthStore } from "@/stores/useAuthStore"
import type { AuditLogEntry } from "@/types/domain"
import { Card } from "./parts"

const LABEL: Record<string, string> = {
  PAYMENT_MARKED_PAID: "Marked an order paid",
  SETTINGS_UPDATED: "Changed outlet settings",
  PRICE_CHANGED: "Changed a dish price",
  ITEM_DELETED: "Deleted a dish",
  STAFF_CREATED: "Added a team member",
  STAFF_UPDATED: "Updated a team member",
  STAFF_PASSWORD_RESET: "Reset a team member's password",
  KITCHEN_PIN_CHANGED: "Changed the kitchen PIN",
  ITEM_CREATED: "Added a dish",
  ITEM_UPDATED: "Edited a dish",
  ITEM_MARKED_SOLD_OUT: "Marked a dish sold out",
  ITEM_MARKED_AVAILABLE: "Marked a dish available",
  CATEGORY_CREATED: "Added a menu category",
  CATEGORY_UPDATED: "Edited a menu category",
  CATEGORY_DELETED: "Deleted a menu category",
  TABLE_ADDED: "Added a table",
  TABLE_REMOVED: "Removed a table",
  STAFF_ROLE_CHANGED: "Changed a team member's role",
  STAFF_DEACTIVATED: "Switched off a sign-in",
  OUTLET_CREATED: "Created an outlet",
  ORGANIZATION_SIGNED_UP: "Account created",
  PASSWORD_CHANGED: "Changed their password",
  PASSWORD_RESET_REQUESTED: "Requested a password reset",
  PASSWORD_RESET_COMPLETED: "Reset their password",
  SESSIONS_REVOKED: "Signed out of every device",
  PROFILE_UPDATED: "Updated their profile",
  ORDER_CANCELLED: "Cancelled an order",
  ORDER_REFUND_REQUESTED: "Refund requested",
  ORDER_REFUND_SETTLED: "Refund settled",
  ORDER_ITEMS_EDITED: "Edited an order",
  AUTO_SOLD_OUT: "Dish sold out automatically",
  AUTO_RESTOCKED: "Dish back in stock automatically",
}
const pretty = (a: string) => LABEL[a] ?? a.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())

function detail(e: AuditLogEntry): string {
  const m = (e.metadata ?? {}) as Record<string, unknown>
  if (e.action === "PRICE_CHANGED") return `${m.name}: ₹${m.from} to ₹${m.to}`
  if (e.action === "PAYMENT_MARKED_PAID") return `Order ${e.entityId.slice(-6)}, ₹${m.amount}`
  if (e.action === "SETTINGS_UPDATED" && Array.isArray(m.changed)) return (m.changed as string[]).join(", ")
  if (e.action === "STAFF_ROLE_CHANGED") {
    const b = (m.before ?? {}) as Record<string, string>
    const a = (m.after ?? {}) as Record<string, string>
    return `${m.target}: ${String(b.role).replace(/_/g, " ").toLowerCase()} to ${String(a.role).replace(/_/g, " ").toLowerCase()}`
  }
  if (typeof m.summary === "string") return m.summary
  if (typeof m.name === "string") return m.name
  if (typeof m.email === "string") return m.email
  return e.reason || e.entityId.slice(-8)
}

/** A picture for each kind of action, so the eye can find "money" or "price" in a long list */
const PICTURE: [RegExp, React.ElementType, StatusTone?][] = [
  [/PAID/, Banknote, "good"], [/REFUND/, Undo2], [/CANCELLED/, X, "stop"], [/PRICE/, Tag], [/SOLD_OUT/, PackageX], [/TABLE/, Armchair],
  [/STAFF/, Users], [/PASSWORD|PIN|SESSIONS/, KeyRound], [/OUTLET|ORGANIZATION/, Store], [/SETTINGS|PROFILE/, Settings2], [/ITEM|CATEGORY|RESTOCKED/, UtensilsCrossed],
]
const pictureOf = (a: string) => PICTURE.find(([re]) => re.test(a)) ?? [null, History]

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })

function Entry({ tone = "quiet", icon, title, sub, at }: { tone?: StatusTone; icon: React.ElementType; title: React.ReactNode; sub?: React.ReactNode; at: string }) {
  return (
    <li className="flex items-start gap-3.5 py-3.5">
      <ToneShape tone={tone} icon={icon} className="h-9 w-9" />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
        <div className="min-w-0 flex-1 basis-52"><p className="break-words text-base font-semibold leading-6">{title}</p>{sub && <p className="break-words text-sm leading-5 text-ink-2">{sub}</p>}</div>
        <time className="text-sm leading-5 text-ink-2" dateTime={at}>{when(at)}</time>
      </div>
    </li>
  )
}
const Loading = () => <p role="status" className="text-[15px] text-ink-2">Loading…</p>
const Nothing = ({ children }: { children: React.ReactNode }) => <p className="text-[15px] text-ink-2">{children}</p>
const LIST = "-my-3.5 divide-y divide-line"
const roleWord = (r: string) => r === "SUPER_OWNER" ? "owner" : r === "STORE_MANAGER" ? "manager" : r.replace(/_/g, " ").toLowerCase()

/** Who did what at this outlet: payments, price edits, settings, staff changes, refunds. */
export function ActivitySection() {
  const outlet = useAuthStore((s) => s.currentOutlet)
  const [items, setItems] = React.useState<AuditLogEntry[] | null>(null)
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!outlet?.id) return
    let alive = true
    api.audit
      .list(outlet.id, { page, limit: 25 })
      .then((r) => alive && (setItems(r.items), setTotal(r.total), setError(null)))
      .catch((e) => alive && setError(errMsg(e)))
    return () => {
      alive = false
    }
  }, [outlet?.id, page])

  return (
    <Card title="Activity log" desc="Who did what here. Nobody can change or delete it." error={error ?? undefined}>
      {items === null ? !error && <Loading /> : items.length === 0 ? <Nothing>Nothing written down yet.</Nothing> : (
        <ul className={LIST}>
          {items.map((e) => {
            const [, icon, tone] = pictureOf(e.action)
            const who = e.staffName ? `${e.staffName}${e.staffRole ? `, ${roleWord(e.staffRole)}` : ""}` : "By itself"
            return <Entry key={e.id} icon={icon} tone={tone} title={pretty(e.action)} sub={`${who}. ${detail(e)}`} at={e.createdAt} />
          })}
        </ul>
      )}
      {total > 25 && (
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
          <span className="text-[15px] text-ink-2">Page {page} of {Math.ceil(total / 25)}</span>
          <Button type="button" variant="ghost" disabled={page * 25 >= total} onClick={() => setPage((p) => p + 1)}>Older</Button>
        </div>
      )}
    </Card>
  )
}

/** Owner only: who signed in (or failed to) and from where. A run of failures for one email is the first sign of someone guessing a password. */
export function SignInActivityCard() {
  const outlet = useAuthStore((s) => s.currentOutlet)
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof api.audit.signIns>> | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!outlet?.id) return
    let alive = true
    api.audit.signIns(outlet.id).then((r) => alive && setRows(r)).catch((e) => alive && setError(errMsg(e)))
    return () => { alive = false }
  }, [outlet?.id])
  return (
    <Card title="Sign-ins" desc="Who signed in, and who tried and could not. Many failed tries for one email can mean someone is guessing a password." error={error ?? undefined}>
      {rows === null ? !error && <Loading /> : rows.length === 0 ? <Nothing>No sign-ins yet.</Nothing> : (
        <ul className={LIST}>
          {rows.slice(0, 30).map((r, i) => (
            <Entry key={i} icon={r.success ? LogIn : ShieldAlert} tone={r.success ? "quiet" : "care"} title={r.email} sub={`${r.success ? "Signed in" : `Could not sign in${r.reason ? `: ${roleWord(r.reason)}` : ""}`}, from ${r.ip ?? "an unknown address"}`} at={r.createdAt} />
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Owner only: transparency about Pangat's own staff. Every time they open your data it is listed here. */
export function PlatformAccessCard() {
  const outlet = useAuthStore((s) => s.currentOutlet)
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof api.audit.platformAccess>> | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!outlet?.id) return
    let alive = true
    api.audit.platformAccess(outlet.id).then((r) => alive && setRows(r)).catch((e) => alive && setError(errMsg(e)))
    return () => { alive = false }
  }, [outlet?.id])
  return (
    <Card title="When Pangat looked at your data" desc="Every time someone from the Pangat team opened your restaurant, to help you or to fix something." error={error ?? undefined}>
      {rows === null ? !error && <Loading /> : rows.length === 0 ? <Nothing>Nobody from Pangat has opened your data.</Nothing> : (
        <ul className={LIST}>
          {rows.map((r, i) => (
            <Entry key={i} icon={Eye} title={`${r.action === "MERCHANT_DATA_CHANGED" ? "Changed" : "Looked at"} ${r.area ?? "your data"}`} sub={`${r.actorName ?? "Pangat team member"}, ${roleWord(String(r.actorRole ?? "staff"))}`} at={r.createdAt} />
          ))}
        </ul>
      )}
    </Card>
  )
}

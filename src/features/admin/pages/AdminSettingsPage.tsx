import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { ScrollRow } from "@/components/ui/ScrollRow"
import { AlertCircle, Bell, Building2, CheckCircle2, Clock, History, Loader2, Lock, Receipt, Store, UserCircle, Users } from "lucide-react"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { api, errMsg } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { DayKey, OutletOperations } from "@/types/domain"
import { DAY_ORDER, GEOFENCE_RADIUS, HHMM, changedOps, geofencePoint, resolveOps } from "../settings/operations"
import { GeofenceCard } from "../settings/GeofenceCard"
import { Card, DecimalInput, Field, Input, Switch } from "../settings/parts"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { TeamSection } from "../settings/TeamSection"
import { UpiConfirmation } from "../settings/UpiConfirmation"
import { OnlinePaymentsCard } from "../settings/OnlinePayments"
import { connectErrorText } from "../settings/onlinePayments"
import { useSearchParams } from "react-router"
import { toast } from "@/components/ui/toast"
import { AccountSection } from "../settings/AccountSection"
import { ActivitySection, PlatformAccessCard, SignInActivityCard } from "../settings/ActivitySection"
import "@/features/landing/landing.css"

type SectionId = "profile" | "ordering" | "channels" | "tax" | "kitchen" | "team" | "account" | "activity"

const SECTIONS: { id: SectionId; group: string; label: string; hint: string; icon: React.ElementType }[] = [
  { id: "profile", group: "Outlet", label: "Outlet profile", hint: "Name and contact", icon: Building2 },
  { id: "ordering", group: "Outlet", label: "Ordering & hours", hint: "Pause, ordering area, open hours", icon: Clock },
  { id: "channels", group: "Outlet", label: "Order types & payments", hint: "How guests order and pay", icon: Store },
  { id: "tax", group: "Outlet", label: "Tax & receipts", hint: "GST, UPI and invoice text", icon: Receipt },
  { id: "kitchen", group: "Outlet", label: "Kitchen & stock", hint: "Alerts, PIN and auto-deduction", icon: Bell },
  { id: "team", group: "People", label: "Team", hint: "Staff and roles", icon: Users },
  { id: "account", group: "People", label: "My account", hint: "Profile and password", icon: UserCircle },
  { id: "activity", group: "People", label: "Activity log", hint: "Who did what", icon: History },
]

interface Form {
  name: string
  branchArea: string
  phone: string
  email: string
  gstin: string
  fssaiLicense: string
  gstPercentage: number
  serviceChargePercentage: number
  hsnSac: string
  upiVpa: string
  isVegOnly: boolean
  kdsNewOrderAlert: boolean
  orderReadyChime: boolean
  outOfStockNotification: boolean
  autoDeductInventory: boolean
  ops: OutletOperations
}

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/

function fromRestaurant(r: ReturnType<typeof useAdminStore.getState>["restaurant"]): Form {
  return {
    name: r.name || "",
    branchArea: r.branchArea || "",
    phone: r.phone || "",
    email: r.email || "",
    gstin: r.gstin || "",
    fssaiLicense: r.fssaiLicense || "",
    gstPercentage: r.gstPercentage ?? 5,
    serviceChargePercentage: r.serviceChargePercentage ?? 0,
    hsnSac: r.hsnSac || "",
    upiVpa: r.upiVpa || "",
    isVegOnly: r.isVegOnly ?? false,
    kdsNewOrderAlert: r.kdsNewOrderAlert ?? true,
    orderReadyChime: r.orderReadyChime ?? true,
    outOfStockNotification: r.outOfStockNotification ?? true,
    autoDeductInventory: r.autoDeductInventory ?? true,
    ops: resolveOps(r.operations),
  }
}

/**
 * The form is built only from settings that were really read, and rebuilt for another outlet. A form opened on blank values, or kept
 * across an outlet switch, would save blanks (or the other outlet's name and UPI ID) over the real settings.
 */
export function AdminSettingsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const outletId = useAdminStore((s) => s.restaurant.id)
  const loading = useAdminStore((s) => s.isLoading)
  if (outletId) return <SettingsForm key={outletId} embedded={embedded} />
  return (
    <Shell embedded={embedded}>
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading settings…</p>
      ) : (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-zinc-300">
          <span>The settings could not be loaded. Nothing has been changed.</span>
          <button type="button" onClick={() => void useAdminStore.getState().fetchDashboardData()} className="min-h-10 rounded-lg border border-white/15 px-3 text-white hover:bg-white/10">Try again</button>
        </div>
      )}
    </Shell>
  )
}

function SettingsForm({ embedded }: { embedded: boolean }) {
  const restaurant = useAdminStore((s) => s.restaurant)
  const updateSettings = useAdminStore((s) => s.updateSettings)
  const user = useAuthStore((s) => s.user)
  const outletSlug = useAuthStore((s) => s.currentOutlet?.slug)
  const isOwner = !user?.role || user?.role === "SUPER_OWNER"
  const canManage = isOwner || user?.role === "STORE_MANAGER"

  const [section, setSection] = React.useState<SectionId>("profile")
  // Razorpay sends the owner back here after connecting (?payments=connected | error&reason=...): show the result once, then tidy the URL
  const [params, setParams] = useSearchParams()
  const [paymentsTick, setPaymentsTick] = React.useState(0)
  const paymentsResult = params.get("payments")
  const paymentsReason = params.get("reason")
  useOnChange(paymentsResult, (r) => {
    if (r) {
      setSection("channels")
      setPaymentsTick((n) => n + 1)
    }
  }, { runOnMount: true })
  React.useEffect(() => {
    if (!paymentsResult) return
    if (paymentsResult === "connected") toast.success("Razorpay connected. Switch on online payments for this outlet below.")
    else toast.error(connectErrorText(paymentsReason))
    setParams({}, { replace: true })
  }, [paymentsResult, paymentsReason, setParams])
  const [form, setForm] = React.useState<Form>(() => fromRestaurant(restaurant))
  const [baseline, setBaseline] = React.useState(() => JSON.stringify(fromRestaurant(restaurant)))
  const [saving, setSaving] = React.useState(false)
  const [status, setStatus] = React.useState<"idle" | "saved" | "error">("idle")
  const [error, setError] = React.useState<string | null>(null)

  // Re-sync when the outlet (or a successful save) changes the source of truth, unless the user is mid-edit
  useOnChange(restaurant, () => {
    const fresh = fromRestaurant(restaurant)
    if (JSON.stringify(form) === baseline) setForm(fresh)
    setBaseline(JSON.stringify(fresh))
  })

  const dirty = JSON.stringify(form) !== baseline
  // the switch below shows what will be saved; its words must not claim guests are already affected
  const savedAccepting = (JSON.parse(baseline) as typeof form).ops.acceptingOrders
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const setOps = (patch: Partial<OutletOperations>) => setForm((f) => ({ ...f, ops: { ...f.ops, ...patch } }))

  // Validation
  const problems = React.useMemo(() => {
    const p: Record<string, string> = {}
    if (form.name.trim().length < 2) p.name = "Enter the outlet name"
    if (form.gstin && !GSTIN_RE.test(form.gstin.trim().toUpperCase())) p.gstin = "GSTIN should be 15 characters, like 27AAAAA0000A1Z5"
    if (form.fssaiLicense && !/^\d{14}$/.test(form.fssaiLicense.trim())) p.fssai = "The FSSAI licence number has 14 digits"
    if (form.gstPercentage < 0 || form.gstPercentage > 28) p.gst = "Enter a rate between 0 and 28"
    if (form.serviceChargePercentage < 0 || form.serviceChargePercentage > 20) p.service = "Service charge can be 0 to 20%"
    if (isOwner && form.upiVpa && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(form.upiVpa.trim())) p.upi = "Enter a valid UPI ID, like name@bank"
    if (!Object.values(form.ops.orderTypes).some(Boolean)) p.types = "Keep at least one order type on"
    if (!Object.values(form.ops.payments).some(Boolean)) p.payments = "Keep at least one payment method on"
    for (const { key, short } of DAY_ORDER) {
      const h = form.ops.hours[key]
      if (!h.closed && (!HHMM.test(h.open) || !HHMM.test(h.close) || h.open === h.close)) p[`hours-${key}`] = `${short}: check the opening and closing time`
    }
    if (form.ops.avgPrepMinutes < 1 || form.ops.avgPrepMinutes > 180) p.prep = "Prep time must be 1 to 180 minutes"
    if (form.ops.delivery.feeRupees < 0 || form.ops.delivery.feeRupees > 1000) p.deliveryFee = "Enter a fee from 0 to 1,000"
    if (form.ops.delivery.minOrderRupees < 0 || form.ops.delivery.minOrderRupees > 100000) p.deliveryMin = "Enter an amount from 0 to 1,00,000"
    const fence = form.ops.geofence
    if (fence.enabled && !geofencePoint(fence)) p.geofence = "Ordering area: set the location of your restaurant"
    else if (fence.radiusMeters < GEOFENCE_RADIUS.min || fence.radiusMeters > GEOFENCE_RADIUS.max) p.geofence = `Ordering area: enter a distance from ${GEOFENCE_RADIUS.min} to ${GEOFENCE_RADIUS.max} metres`
    return p
  }, [form])
  const firstProblem = Object.values(problems)[0]

  const save = async () => {
    if (firstProblem) {
      setStatus("error")
      setError(firstProblem)
      return
    }
    setSaving(true)
    setStatus("idle")
    setError(null)
    try {
      await updateSettings(
        {
          name: form.name.trim(),
          branchArea: form.branchArea.trim() || undefined,
          phone: form.phone.trim(),
          email: form.email.trim(),
          gstin: form.gstin.trim().toUpperCase(),
          fssaiLicense: form.fssaiLicense.trim(),
          hsnSac: form.hsnSac.trim(),
          gstPercentage: Number(form.gstPercentage),
          serviceChargePercentage: Number(form.serviceChargePercentage),
          isVegOnly: form.isVegOnly,
          kdsNewOrderAlert: form.kdsNewOrderAlert,
          orderReadyChime: form.orderReadyChime,
          outOfStockNotification: form.outOfStockNotification,
          autoDeductInventory: form.autoDeductInventory,
          ...(isOwner ? { upiVpa: form.upiVpa.trim() } : {}),
          operations: changedOps(form.ops, restaurant.operations),
        },
        outletSlug
      )
      setStatus("saved")
      setTimeout(() => setStatus("idle"), 3500)
    } catch (e) {
      setStatus("error")
      setError(e instanceof Error ? e.message : "Couldn’t save your changes")
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    setForm(fromRestaurant(restaurant))
    setStatus("idle")
    setError(null)
  }

  const ops = form.ops

  return (
    <Shell embedded={embedded}>
      {!embedded && (
        <p className="mb-5 text-sm text-zinc-500">How {form.name || "your outlet"} runs: hours, ordering, payments, tax and the kitchen.</p>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[224px_minmax(0,1fr)] md:gap-6">
        {/* Section nav: a rounded panel on desktop, a scrolling tab strip on phones */}
        <nav aria-label="Settings sections" className="md:sticky md:top-2 md:self-start md:rounded-2xl md:border md:border-white/[0.07] md:bg-white/[0.025] md:p-2.5">
          <ScrollRow role="tablist" aria-label="Settings sections" className="-mx-1 flex gap-1 px-1 pb-1 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0 md:pb-0">
            {SECTIONS.filter((x) => (x.id === "team" || x.id === "activity" ? canManage : true)).map((s, i, arr) => {
              const Icon = s.icon
              const on = section === s.id
              const startsGroup = i > 0 && s.group !== arr[i - 1].group
              return (
                <React.Fragment key={s.id}>
                  {startsGroup && <span aria-hidden className="mx-2 my-1.5 hidden h-px bg-white/[0.07] md:block" />}
                  {(i === 0 || startsGroup) && <span aria-hidden className="hidden px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500 md:block">{s.group}</span>}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setSection(s.id)}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] transition-colors md:w-full",
                      on ? "bg-white/[0.09] font-medium text-white" : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", on ? "text-emerald-400" : "text-zinc-500")} />
                    <span className="whitespace-nowrap">{s.label}</span>
                  </button>
                </React.Fragment>
              )
            })}
          </ScrollRow>
        </nav>

        {/* Panel */}
        <div className="min-w-0 space-y-6">
          {section === "profile" && (
            <Card title="Outlet profile" desc="What guests and your team see.">
              <Field label="Outlet name" error={problems.name}>
                <Input value={form.name} onChange={(v) => set("name", v)} />
              </Field>
              <Field label="Area / branch" optional hint="Shown next to the name, e.g. Koregaon Park.">
                <Input value={form.branchArea} onChange={(v) => set("branchArea", v)} placeholder="Koregaon Park, Pune" />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Phone" optional><Input value={form.phone} onChange={(v) => set("phone", v)} inputMode="tel" /></Field>
                <Field label="Email" optional><Input value={form.email} onChange={(v) => set("email", v)} type="email" /></Field>
              </div>
            </Card>
          )}

          {section === "ordering" && (
            <>
              <Card title="Accepting orders" desc="Pause ordering instantly, for example when the kitchen is overwhelmed or you are closing early.">
                <Switch
                  checked={ops.acceptingOrders}
                  onChange={(v) => setOps({ acceptingOrders: v })}
                  label={ops.acceptingOrders === savedAccepting ? (ops.acceptingOrders ? "Taking orders" : "Ordering is paused") : ops.acceptingOrders ? "Orders open again when you save" : "Ordering pauses when you save"}
                  desc={ops.acceptingOrders ? "Guests can place orders from their table." : "Guests see your message and cannot place new orders. Existing orders are not affected."}
                  tone={ops.acceptingOrders ? "good" : "warn"}
                />
                {!ops.acceptingOrders && (
                  <Field label="Message to guests" optional hint="Shown on the menu while paused.">
                    <Input value={ops.pausedMessage} onChange={(v) => setOps({ pausedMessage: v })} placeholder="The kitchen is catching up. Please ask our staff to order." maxLength={200} />
                  </Field>
                )}
                <Field label="Typical prep time" error={problems.prep} hint="Shown to guests when they track their order.">
                  <div className="flex items-center gap-2">
                    <Input value={String(ops.avgPrepMinutes)} onChange={(v) => setOps({ avgPrepMinutes: Number(v.replace(/\D/g, "")) || 0 })} inputMode="numeric" className="!w-24 text-center" />
                    <span className="text-sm text-zinc-500">minutes</span>
                  </div>
                </Field>
              </Card>

              <GeofenceCard value={ops.geofence} onChange={(patch) => setForm((f) => ({ ...f, ops: { ...f.ops, geofence: { ...f.ops.geofence, ...patch } } }))} delivery={ops.orderTypes.delivery} error={problems.geofence} />

              <Card title="Opening hours" desc="Your weekly schedule. Times are in India Standard Time; a closing time earlier than opening means the shift runs past midnight.">
                <Switch
                  checked={ops.enforceHours}
                  onChange={(v) => setOps({ enforceHours: v })}
                  label="Only accept orders during opening hours"
                  desc={ops.enforceHours ? "Orders outside these hours are blocked automatically." : "Hours are shown for information only; guests can order any time."}
                />
                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08]">
                  {DAY_ORDER.map(({ key, label }) => {
                    const h = ops.hours[key]
                    const bad = Boolean(problems[`hours-${key}`])
                    const upd = (patch: Partial<typeof h>) => setOps({ hours: { ...ops.hours, [key]: { ...h, ...patch } } as OutletOperations["hours"] })
                    return (
                      <div key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                        <span className="w-24 text-[13.5px] text-zinc-300">{label}</span>
                        <label className="flex items-center gap-2 text-xs text-zinc-500">
                          <input type="checkbox" checked={!h.closed} onChange={(e) => upd({ closed: !e.target.checked })} className="h-4 w-4 accent-emerald-500" aria-label={`${label} open`} />
                          {h.closed ? "Closed" : "Open"}
                        </label>
                        {!h.closed && (
                          <div className="ml-auto flex items-center gap-2">
                            <input type="time" value={h.open} onChange={(e) => upd({ open: e.target.value })} aria-label={`${label} opens`} className={cn("h-9 rounded-lg border bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-emerald-400/50", bad ? "border-rose-400/50" : "border-white/10")} />
                            <span className="text-zinc-500">to</span>
                            <input type="time" value={h.close} onChange={(e) => upd({ close: e.target.value })} aria-label={`${label} closes`} className={cn("h-9 rounded-lg border bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-emerald-400/50", bad ? "border-rose-400/50" : "border-white/10")} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const m = ops.hours.mon
                    setOps({ hours: Object.fromEntries(DAY_ORDER.map(({ key }) => [key, { ...m }])) as Record<DayKey, typeof m> })
                  }}
                  className="text-[13px] text-emerald-300 underline-offset-4 hover:underline"
                >
                  Copy Monday’s hours to every day
                </button>
              </Card>
            </>
          )}

          {section === "channels" && (
            <>
              <Card title="Order types" desc="Choose how guests can order from you." error={problems.types}>
                <Switch checked={ops.orderTypes.dineIn} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, dineIn: v } })} label="Dine-in" desc="Scan the table QR, order and pay from the seat." />
                <Switch checked={ops.orderTypes.takeaway} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, takeaway: v } })} label="Takeaway" desc="Guests order ahead and collect at the counter." />
                <Switch checked={ops.orderTypes.delivery} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, delivery: v } })} label="Delivery" desc="Orders delivered to an address you serve." />
                {ops.orderTypes.delivery && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Delivery fee (₹)" error={problems.deliveryFee} hint="Added to every delivery order. Use 0 for free delivery.">
                      <DecimalInput value={ops.delivery.feeRupees} onValue={(n) => setOps({ delivery: { ...ops.delivery, feeRupees: n } })} className="!w-32" />
                    </Field>
                    <Field label="Minimum order for delivery (₹)" error={problems.deliveryMin} hint="Food total before tax. Use 0 for no minimum.">
                      <DecimalInput value={ops.delivery.minOrderRupees} onValue={(n) => setOps({ delivery: { ...ops.delivery, minOrderRupees: n } })} className="!w-32" />
                    </Field>
                  </div>
                )}
              </Card>
              <OnlinePaymentsCard isOwner={isOwner} canManage={canManage} online={ops.payments.online} onToggle={(v) => setOps({ payments: { ...ops.payments, online: v } })} refreshKey={paymentsTick} />
              <Card title="Payment methods" desc="Guests only see the methods you leave on." error={problems.payments}>
                <Switch checked={ops.payments.upi} onChange={(v) => setOps({ payments: { ...ops.payments, upi: v } })} label="UPI (pay now)" desc="Google Pay, PhonePe, Paytm and CRED, straight to your bank." />
                <Switch checked={ops.payments.payAtCounter} onChange={(v) => setOps({ payments: { ...ops.payments, payAtCounter: v } })} label="Pay at counter" desc="For dine-in and takeaway guests who prefer to pay staff." />
                <Switch checked={ops.payments.cod} onChange={(v) => setOps({ payments: { ...ops.payments, cod: v } })} label="Cash on delivery" desc="Collected by your rider on delivery orders." />
              </Card>
              <Card title="Who can settle a bill" desc="Keeping order-taking and money handling with different people is the simplest protection against billing mistakes and theft.">
                <Switch checked={ops.stewardCanSettle} onChange={(v) => setOps({ stewardCanSettle: v })} label="Let stewards mark bills as paid" desc="Off by default: only the cashier, manager or owner settles. Turn on only for a small team where stewards also take payment. Every change is recorded in the activity log." />
              </Card>
              <Card title="Menu rules">
                <Switch checked={form.isVegOnly} onChange={(v) => set("isVegOnly", v)} label="Pure vegetarian outlet" desc="Hides non-veg dishes from guests and from new menu items." />
              </Card>
            </>
          )}

          {section === "tax" && (
            <>
              <Card title="GST" desc={isOwner ? "Applied to every guest bill and printed on receipts." : "Applied to every guest bill. Only the owner can change tax details."}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
                  <Field label="GSTIN" optional error={problems.gstin}><Input value={form.gstin} onChange={(v) => set("gstin", v.toUpperCase())} disabled={!isOwner} className="font-mono uppercase" maxLength={15} placeholder="27AAAAA0000A1Z5" /></Field>
                  <Field label="GST rate (%)" error={problems.gst}><DecimalInput value={form.gstPercentage} onValue={(n) => set("gstPercentage", n)} disabled={!isOwner} /></Field>
                </div>
                <Field label="HSN / SAC code" optional hint="9963 is the usual code for restaurant services."><Input value={form.hsnSac} onChange={(v) => set("hsnSac", v)} disabled={!isOwner} className="!w-40 font-mono" maxLength={10} /></Field>
                <Field label="FSSAI licence number" optional error={problems.fssai} hint="14 digits. The law requires it on every bill; it is printed on yours automatically."><Input value={form.fssaiLicense} onChange={(v) => set("fssaiLicense", v.replace(/\D/g, "").slice(0, 14))} disabled={!isOwner} className="!w-56 font-mono" inputMode="numeric" maxLength={14} placeholder="12345678901234" /></Field>
              </Card>
              <Card title="Service charge" desc="Offered to guests as an optional line they can choose at checkout. By law it is never added to a bill by default, and a guest can remove it before paying. Set 0 to stop offering it.">
                <Field label="Service charge (%)" error={problems.service} hint="When a guest chooses it, GST is charged on the food, the service charge and any delivery fee together.">
                  <DecimalInput value={form.serviceChargePercentage} onValue={(n) => set("serviceChargePercentage", n)} disabled={!isOwner} className="!w-32" />
                </Field>
              </Card>
              <Card title="Settlement" desc="Where guest payments land.">
                <Field label="UPI ID" error={problems.upi} hint={isOwner ? "Guests pay this ID directly and Pangat takes no commission. Your cashier confirms each payment." : "Only the owner can change the settlement account."}>
                  <div className="relative">
                    <Input value={form.upiVpa} onChange={(v) => set("upiVpa", v)} disabled={!isOwner} className="font-mono" autoCapitalize="none" />
                    {!isOwner && <Lock className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />}
                  </div>
                </Field>
                <UpiConfirmation savedVpa={restaurant.upiVpa || ""} typedVpa={form.upiVpa} confirmedAt={restaurant.upiVpaConfirmedAt} outletId={restaurant.id} isOwner={isOwner} />
              </Card>
              <Card title="Receipts" desc="Printed at the bottom of every customer receipt.">
                <Field label="Footer message" optional hint="e.g. Thank you for dining with us. Follow us @yourcafe.">
                  <textarea value={ops.receiptFooter} onChange={(e) => setOps({ receiptFooter: e.target.value })} maxLength={240} rows={3} className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[15px] text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400/50" placeholder="Thank you for dining with us!" />
                  <p className="mt-1 text-right text-xs text-zinc-500">{ops.receiptFooter.length}/240</p>
                </Field>
              </Card>
            </>
          )}

          {section === "kitchen" && (
            <>
              <Card title="Kitchen alerts" desc="What the kitchen screen does when things happen.">
                <Switch checked={form.kdsNewOrderAlert} onChange={(v) => set("kdsNewOrderAlert", v)} label="Chime on new orders" desc="Plays a sound on the kitchen display for every new order, paid or not." />
                <Switch checked={form.orderReadyChime} onChange={(v) => set("orderReadyChime", v)} label="Chime when an order is ready" desc="Alerts front-of-house to collect a finished order." />
                <Switch checked={form.outOfStockNotification} onChange={(v) => set("outOfStockNotification", v)} label="Out-of-stock alerts" desc="Notifies the team when an item is marked sold out." />
              </Card>
              <KitchenPinCard outletId={restaurant.id || undefined} />
              <Card title="Inventory" desc="Keep stock counts honest without extra work.">
                <Switch checked={form.autoDeductInventory} onChange={(v) => set("autoDeductInventory", v)} label="Deduct ingredients automatically" desc="Each order reduces stock using the dish’s recipe." />
              </Card>
            </>
          )}

          {section === "team" && <TeamSection />}
          {section === "account" && <AccountSection />}
          {section === "activity" && (
            <>
              <ActivitySection />
              {isOwner && <SignInActivityCard />}
              {isOwner && <PlatformAccessCard />}
            </>
          )}
        </div>
      </div>

      {/* Save bar: only when there is something to save */}
      <div
        className={cn(
          "z-20 flex items-center justify-between gap-3 border-t border-white/[0.07] bg-[#0c0c0f]/95 px-5 py-3.5 backdrop-blur-xl transition-all duration-300",
          embedded ? "sticky -bottom-6 -mx-4 mt-6 -mb-6 rounded-b-[1.6rem] sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:px-8" : "sticky bottom-0 -mx-4 mt-8 sm:-mx-6 sm:px-6",
          dirty || status !== "idle" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"
        )}
        role="status"
        // T-071: with nothing changed the hidden bar must not announce "Unsaved changes"
        aria-hidden={!(dirty || status !== "idle")}
        inert={!(dirty || status !== "idle")}
      >
        <div className="flex min-w-0 items-center gap-2 text-sm">
          {status === "saved" ? (
            <span className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Settings saved</span>
          ) : status === "error" ? (
            <span className="flex min-w-0 items-center gap-2 text-rose-300"><AlertCircle className="h-4 w-4 shrink-0" /> <span className="truncate">{error}</span></span>
          ) : (
            <span className="flex items-center gap-2 text-zinc-300"><span className="h-2 w-2 rounded-full bg-amber-300" /> Unsaved changes</span>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button onClick={discard} disabled={!dirty || saving} className="lp-btn lp-btn-ghost !h-10 !px-4 !text-sm disabled:opacity-40">Discard</button>
          <button onClick={() => void save()} disabled={!dirty || saving} className="lp-btn lp-btn-primary !h-10 !px-5 !text-sm disabled:opacity-50">
            {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : "Save changes"}
          </button>
        </div>
      </div>
    </Shell>
  )
}

/** Embedded (modal): transparent, no own page chrome. Page: same header/padding as every other console screen. */
function Shell({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  if (embedded) return <div className="lp !bg-transparent text-zinc-100">{children}</div>
  return (
    <PageShell>
      <PageHeader crumb="Settings" title="Settings" />
      <div className="lp !bg-transparent w-full flex-1 p-4 text-zinc-100 sm:p-6">{children}</div>
    </PageShell>
  )
}


/** Kitchen display sign-in PIN: shown once configured; never readable back. */
function KitchenPinCard({ outletId }: { outletId?: string }) {
  const [configured, setConfigured] = React.useState<boolean | null>(null)
  const [pin, setPin] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null)

  React.useEffect(() => {
    if (!outletId) return
    api.kitchenPin.status(outletId).then((r) => setConfigured(r.configured)).catch(() => setConfigured(null))
  }, [outletId])

  const save = async () => {
    if (!outletId || !/^\d{4,6}$/.test(pin)) return
    setSaving(true)
    setMsg(null)
    try {
      await api.kitchenPin.set(outletId, pin)
      setConfigured(true)
      setPin("")
      setMsg({ ok: true, text: "Kitchen PIN saved. Tablets already signed in stay signed in." })
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) })
    } finally {
      setSaving(false)
    }
  }

  const valid = /^\d{4,6}$/.test(pin)
  return (
    <Card title="Kitchen display PIN" desc="Your kitchen signs in with this PIN and the outlet ID (the last part of your kitchen display link) on the Kitchen PIN tab of the sign-in page. It can only open the kitchen screen.">
      <div>
        <label htmlFor="kitchen-pin" className="mb-1.5 block text-[13px] text-zinc-300">{configured ? "Set a new PIN" : "Create a PIN"}</label>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            id="kitchen-pin"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => e.key === "Enter" && valid && void save()}
            inputMode="numeric"
            autoComplete="off"
            placeholder="4 to 6 digits"
            className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 font-mono text-[15px] tracking-[0.3em] text-white outline-none transition-colors placeholder:font-sans placeholder:tracking-normal placeholder:text-zinc-500 focus:border-emerald-400/60 focus:bg-white/[0.06] focus:ring-2 focus:ring-emerald-400/15 sm:max-w-[220px]"
          />
          <button type="button" onClick={() => void save()} disabled={saving || !valid || !outletId} className="lp-btn lp-btn-primary !h-11 !px-6 !text-sm disabled:opacity-50 sm:w-auto">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : configured ? "Change PIN" : "Save PIN"}
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500">
          <span className={cn("h-1.5 w-1.5 rounded-full", configured ? "bg-emerald-400" : "bg-amber-300")} />
          {configured === null ? "Checking…" : configured ? "A kitchen PIN is set. Choose a new one above to replace it." : "No kitchen PIN yet: the kitchen screen can't be opened with a PIN."}
        </p>
        {msg && <p role={msg.ok ? "status" : "alert"} className={cn("mt-2 text-xs", msg.ok ? "text-emerald-300" : "text-rose-300")}>{msg.text}</p>}
      </div>
    </Card>
  )
}

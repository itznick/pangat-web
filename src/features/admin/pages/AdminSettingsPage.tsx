import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { ScrollRow } from "@/components/ui/ScrollRow"
import { CheckCircle2, CircleAlert, Loader2, Lock } from "lucide-react"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { api, errMsg } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { DayKey, OutletOperations } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty"
import { Input as BaseInput } from "@/components/ui/input"
import { Banner } from "@/components/ui/status"
import { Switch as Knob } from "@/components/ui/switch"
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

const SECTIONS = [
  { id: "profile", label: "Outlet" },
  { id: "ordering", label: "Ordering and hours" },
  { id: "channels", label: "Order types and payments" },
  { id: "tax", label: "Tax and bills" },
  { id: "kitchen", label: "Kitchen and stock" },
  { id: "team", label: "Team" },
  { id: "account", label: "My account" },
  { id: "activity", label: "Activity log" },
] as const
type SectionId = (typeof SECTIONS)[number]["id"]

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
export function AdminSettingsPage() {
  const outletId = useAdminStore((s) => s.restaurant.id)
  const loading = useAdminStore((s) => s.isLoading)
  if (outletId) return <SettingsForm key={outletId} />
  return (
    <Shell>
      <section className="rounded-3xl bg-surface-low">
        {loading ? (
          <p role="status" className="flex items-center justify-center gap-2 p-16 text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading settings…</p>
        ) : (
          <EmptyState tone="stop" title="Your settings could not be loaded" action={<Button onClick={() => void useAdminStore.getState().fetchDashboardData()}>Try again</Button>}>Nothing has been changed.</EmptyState>
        )}
      </section>
    </Shell>
  )
}

function SettingsForm() {
  const restaurant = useAdminStore((s) => s.restaurant)
  const updateSettings = useAdminStore((s) => s.updateSettings)
  const user = useAuthStore((s) => s.user)
  const outletSlug = useAuthStore((s) => s.currentOutlet?.slug)
  const isOwner = !user?.role || user?.role === "SUPER_OWNER"
  const canManage = isOwner || user?.role === "STORE_MANAGER"

  // Razorpay sends the owner back here after connecting (?payments=connected | error&reason=...): show the result once, then tidy the URL
  const [params, setParams] = useSearchParams()
  // ?section=tax opens that part, so other screens can send the owner straight to what needs changing
  const [section, setSection] = React.useState<SectionId>(() => SECTIONS.find((x) => x.id === params.get("section"))?.id ?? "profile")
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
    if (paymentsResult === "connected") toast.success("Razorpay connected. Now switch on online payments below.")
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
    if (form.name.trim().length < 2) p.name = "Enter the name of your outlet"
    if (form.gstin && !GSTIN_RE.test(form.gstin.trim().toUpperCase())) p.gstin = "A GSTIN has 15 letters and numbers, like 27AAAAA0000A1Z5"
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
  }, [form, isOwner])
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
    <Shell>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[232px_minmax(0,1fr)] md:gap-6">
        {/* A list beside the page on a computer, a scrolling row on a phone */}
        <nav aria-label="Settings sections" className="min-w-0 md:sticky md:top-4">
          <ScrollRow role="tablist" aria-label="Settings sections" className="-mx-4 flex gap-2 px-4 pb-1 sm:-mx-6 sm:px-6 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0 md:pb-0">
            {SECTIONS.filter((x) => (x.id === "team" || x.id === "activity" ? canManage : true)).map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={section === s.id}
                onClick={() => setSection(s.id)}
                className={cn(
                  "min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-left text-[15px] font-semibold md:min-h-12 md:w-full md:px-5",
                  section === s.id ? "bg-mist text-on-mist" : "text-ink-2 hover:bg-surface-high hover:text-ink max-md:bg-surface-low",
                )}
              >
                {s.label}
              </button>
            ))}
          </ScrollRow>
        </nav>

        {/* Panel */}
        <div className="min-w-0 max-w-3xl space-y-4">
          {section === "profile" && (
            <Card title="Outlet" desc="What guests and your team see.">
              <Field label="Name" error={problems.name}>
                <Input value={form.name} onChange={(v) => set("name", v)} />
              </Field>
              <Field label="Area" optional hint="Shown next to the name.">
                <Input value={form.branchArea} onChange={(v) => set("branchArea", v)} placeholder="Koregaon Park, Pune" />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Phone" optional hint="Printed on bills."><Input value={form.phone} onChange={(v) => set("phone", v)} inputMode="tel" /></Field>
                <Field label="Email" optional><Input value={form.email} onChange={(v) => set("email", v)} type="email" /></Field>
              </div>
            </Card>
          )}

          {section === "ordering" && (
            <>
              <Card title="Taking orders" desc="Switch this off when the kitchen is full or you are closing early.">
                <Switch
                  checked={ops.acceptingOrders}
                  onChange={(v) => setOps({ acceptingOrders: v })}
                  label={ops.acceptingOrders === savedAccepting ? (ops.acceptingOrders ? "Taking orders" : "Ordering is paused") : ops.acceptingOrders ? "Orders open again when you save" : "Ordering pauses when you save"}
                  desc={ops.acceptingOrders ? "Guests can place orders from their table." : "Guests see your message and cannot order. Orders already placed carry on."}
                  tone={ops.acceptingOrders ? "good" : "warn"}
                />
                {!ops.acceptingOrders && (
                  <Field label="Message to guests" optional hint="Shown on the menu while you are paused.">
                    <Input value={ops.pausedMessage} onChange={(v) => setOps({ pausedMessage: v })} placeholder="The kitchen is catching up. Please ask our staff to order." maxLength={200} />
                  </Field>
                )}
                <Field label="Usual cooking time" error={problems.prep} hint="Guests see this while they wait.">
                  <div className="flex items-center gap-2">
                    <Input value={String(ops.avgPrepMinutes)} onChange={(v) => setOps({ avgPrepMinutes: Number(v.replace(/\D/g, "")) || 0 })} inputMode="numeric" className="w-24 text-center" />
                    <span className="text-[15px] text-ink-2">minutes</span>
                  </div>
                </Field>
              </Card>

              <GeofenceCard value={ops.geofence} onChange={(patch) => setForm((f) => ({ ...f, ops: { ...f.ops, geofence: { ...f.ops.geofence, ...patch } } }))} delivery={ops.orderTypes.delivery} error={problems.geofence} />

              <Card title="Opening hours" desc="India time. If you close after midnight, just put the later time, like 1:00 am.">
                <Switch
                  checked={ops.enforceHours}
                  onChange={(v) => setOps({ enforceHours: v })}
                  label="Only take orders in these hours"
                  desc={ops.enforceHours ? "Outside these hours, guests can look at the menu but not order." : "Guests see your hours, and can order at any time."}
                />
                <ul className="divide-y divide-line">
                  {DAY_ORDER.map(({ key, label }) => {
                    const h = ops.hours[key]
                    const problem = problems[`hours-${key}`]
                    const upd = (patch: Partial<typeof h>) => setOps({ hours: { ...ops.hours, [key]: { ...h, ...patch } } as OutletOperations["hours"] })
                    return (
                      <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                        <span className="w-24 text-base font-semibold">{label}</span>
                        <Knob checked={!h.closed} onCheckedChange={(v) => upd({ closed: !v })} aria-label={`${label} open`} />
                        {h.closed ? <span className="text-[15px] text-ink-2">Closed</span> : (
                          <span className="ml-auto flex items-center gap-2 max-sm:ml-0 max-sm:w-full">
                            <BaseInput type="time" value={h.open} onChange={(e) => upd({ open: e.target.value })} aria-label={`${label} opens`} aria-invalid={Boolean(problem)} className="h-11 w-auto min-w-0 px-3 dark:[color-scheme:dark] max-sm:flex-1" />
                            <span className="text-[15px] text-ink-2">to</span>
                            <BaseInput type="time" value={h.close} onChange={(e) => upd({ close: e.target.value })} aria-label={`${label} closes`} aria-invalid={Boolean(problem)} className="h-11 w-auto min-w-0 px-3 dark:[color-scheme:dark] max-sm:flex-1" />
                          </span>
                        )}
                        {problem && <p role="alert" className="w-full text-sm font-semibold text-kokum">{problem}</p>}
                      </li>
                    )
                  })}
                </ul>
                <Button
                  type="button"
                  variant="ghost"
                  className="-ml-4"
                  onClick={() => {
                    const m = ops.hours.mon
                    setOps({ hours: Object.fromEntries(DAY_ORDER.map(({ key }) => [key, { ...m }])) as Record<DayKey, typeof m> })
                  }}
                >
                  Use Monday’s hours for every day
                </Button>
              </Card>
            </>
          )}

          {section === "channels" && (
            <>
              <Card title="How guests can order" error={problems.types}>
                <Switch checked={ops.orderTypes.dineIn} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, dineIn: v } })} label="Dine-in" desc="Scan the table, order and pay from the seat." />
                <Switch checked={ops.orderTypes.takeaway} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, takeaway: v } })} label="Takeaway" desc="Order ahead, collect at the counter." />
                <Switch checked={ops.orderTypes.delivery} onChange={(v) => setOps({ orderTypes: { ...ops.orderTypes, delivery: v } })} label="Delivery" desc="To an address you serve." />
                {ops.orderTypes.delivery && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Delivery fee (₹)" error={problems.deliveryFee} hint="0 means free delivery.">
                      <DecimalInput value={ops.delivery.feeRupees} onValue={(n) => setOps({ delivery: { ...ops.delivery, feeRupees: n } })} className="max-w-32" />
                    </Field>
                    <Field label="Smallest delivery order (₹)" error={problems.deliveryMin} hint="Food total before tax. 0 means any amount.">
                      <DecimalInput value={ops.delivery.minOrderRupees} onValue={(n) => setOps({ delivery: { ...ops.delivery, minOrderRupees: n } })} className="max-w-32" />
                    </Field>
                  </div>
                )}
              </Card>
              <OnlinePaymentsCard isOwner={isOwner} canManage={canManage} online={ops.payments.online} onToggle={(v) => setOps({ payments: { ...ops.payments, online: v } })} refreshKey={paymentsTick} />
              <Card title="How guests can pay" desc="Guests see only what you leave on." error={problems.payments}>
                <Switch checked={ops.payments.upi} onChange={(v) => setOps({ payments: { ...ops.payments, upi: v } })} label="UPI" desc="Google Pay, PhonePe, Paytm and others, straight to your bank." />
                <Switch checked={ops.payments.payAtCounter} onChange={(v) => setOps({ payments: { ...ops.payments, payAtCounter: v } })} label="Pay at counter" desc="Cash or card to your team, for dine-in and takeaway." />
                <Switch checked={ops.payments.cod} onChange={(v) => setOps({ payments: { ...ops.payments, cod: v } })} label="Cash on delivery" desc="Your rider collects it." />
              </Card>
              <Card title="Who can mark a bill paid">
                <Switch checked={ops.stewardCanSettle} onChange={(v) => setOps({ stewardCanSettle: v })} label="Let stewards do it" desc="Off is safer: one person takes orders, another takes money. Every change is kept in the activity log." />
              </Card>
              <Card title="Your menu">
                <Switch checked={form.isVegOnly} onChange={(v) => set("isVegOnly", v)} label="Pure vegetarian" desc="Hides non-veg dishes from guests, and from new dishes you add." />
              </Card>
            </>
          )}

          {section === "tax" && (
            <>
              {!isOwner && <Banner tone="quiet" icon={Lock} title="Only the owner can change tax and the UPI ID">You can look, and change the line at the bottom of the bill.</Banner>}
              <Card title="GST" desc="Added to every bill and printed on it.">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
                  <Field label="GSTIN" optional error={problems.gstin}><Input value={form.gstin} onChange={(v) => set("gstin", v.toUpperCase())} disabled={!isOwner} className="uppercase" maxLength={15} placeholder="27AAAAA0000A1Z5" /></Field>
                  <Field label="GST rate (%)" error={problems.gst}><DecimalInput value={form.gstPercentage} onValue={(n) => set("gstPercentage", n)} disabled={!isOwner} /></Field>
                </div>
                <Field label="SAC code" optional hint="9963 is the usual code for restaurants."><Input value={form.hsnSac} onChange={(v) => set("hsnSac", v)} disabled={!isOwner} className="max-w-40" maxLength={10} /></Field>
                <Field label="FSSAI number" optional error={problems.fssai} hint="14 digits. The law asks for it on bills, and we print it on yours."><Input value={form.fssaiLicense} onChange={(v) => set("fssaiLicense", v.replace(/\D/g, "").slice(0, 14))} disabled={!isOwner} className="max-w-56" inputMode="numeric" maxLength={14} placeholder="12345678901234" /></Field>
              </Card>
              <Card title="Service charge" desc="Guests can choose it at checkout. By law it is never added by itself. Put 0 to stop offering it.">
                <Field label="Percent" error={problems.service} hint="GST is charged on the service charge too.">
                  <DecimalInput value={form.serviceChargePercentage} onValue={(n) => set("serviceChargePercentage", n)} disabled={!isOwner} className="max-w-32" />
                </Field>
              </Card>
              <Card title="UPI ID" desc="Guests pay this ID directly. Pangat takes nothing.">
                <Field label="UPI ID" error={problems.upi} hint={isOwner ? "Your cashier confirms each payment." : "Only the owner can change this."}>
                  <div className="relative">
                    <Input value={form.upiVpa} onChange={(v) => set("upiVpa", v)} disabled={!isOwner} autoCapitalize="none" />
                    {!isOwner && <Lock className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />}
                  </div>
                </Field>
                <UpiConfirmation savedVpa={restaurant.upiVpa || ""} typedVpa={form.upiVpa} confirmedAt={restaurant.upiVpaConfirmedAt} outletId={restaurant.id} isOwner={isOwner} />
              </Card>
              <Card title="Bills">
                <Field label="Last line on the bill" optional hint={`${ops.receiptFooter.length} of 240 letters`}>
                  <textarea value={ops.receiptFooter} onChange={(e) => setOps({ receiptFooter: e.target.value })} maxLength={240} rows={3} className="w-full resize-none" placeholder="Thank you for eating with us!" />
                </Field>
              </Card>
            </>
          )}

          {section === "kitchen" && (
            <>
              <Card title="Kitchen screen">
                <Switch checked={form.kdsNewOrderAlert} onChange={(v) => set("kdsNewOrderAlert", v)} label="Chime for new orders" desc="A sound on the kitchen screen for every new order, paid or not." />
                <Switch checked={form.orderReadyChime} onChange={(v) => set("orderReadyChime", v)} label="Chime when food is ready" desc="For the people serving." />
                <Switch checked={form.outOfStockNotification} onChange={(v) => set("outOfStockNotification", v)} label="Tell the team when a dish sells out" desc="A note goes to your team." />
              </Card>
              <KitchenPinCard outletId={restaurant.id || undefined} />
              <Card title="Stock">
                <Switch checked={form.autoDeductInventory} onChange={(v) => set("autoDeductInventory", v)} label="Take ingredients off by itself" desc="Each order uses the dish’s recipe." />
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

      {/* The dark bar follows you until you save or undo, so nothing is lost by accident */}
      <div
        className={cn(
          "sticky bottom-3 z-20 mt-6 flex max-w-3xl items-center justify-between gap-3 rounded-[24px] bg-night py-2 pl-5 pr-2 text-on-night shadow-lg transition-[translate,opacity] duration-300 md:ml-[256px]",
          dirty || status !== "idle" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[200%] opacity-0",
        )}
        role="status"
        // T-071: with nothing changed the hidden bar must not announce "Not saved yet"
        aria-hidden={!(dirty || status !== "idle")}
        inert={!(dirty || status !== "idle")}
      >
        <p className="flex min-h-11 min-w-0 items-center gap-2 text-[15px] font-semibold leading-5">
          {status === "saved" ? <><CheckCircle2 className="h-5 w-5 shrink-0" /> Saved. Guests see it now.</> : status === "error" ? <><CircleAlert className="h-5 w-5 shrink-0" /> <span>{error}</span></> : "Not saved yet"}
        </p>
        {(dirty || saving) && (
          <div className="flex shrink-0 gap-1">
            <button type="button" onClick={discard} disabled={saving} className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-night-act hover:bg-on-night/10">Undo</button>
            <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-night-act px-5 text-[15px] font-semibold text-night">
              {saving && <Loader2 className="h-5 w-5 animate-spin" />} {saving ? "Saving…" : "Save"}
            </button>
          </div>
        )}
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageShell>
      <PageHeader title="Settings" />
      <div className="w-full flex-1 p-4 sm:px-6">{children}</div>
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
    <Card title="Kitchen PIN" desc="The kitchen signs in with this PIN and your outlet ID, on the Kitchen tab of the sign-in page. It opens the kitchen screen and nothing else.">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) void save() }}>
        <label htmlFor="kitchen-pin" className="mb-1.5 block text-[15px] font-semibold leading-5">{configured ? "Set a new PIN" : "Create a PIN"}</label>
        <div className="flex flex-wrap gap-2">
          <BaseInput id="kitchen-pin" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" placeholder="4 to 6 numbers" className="w-44" />
          <Button type="submit" variant="secondary" className="h-12" disabled={saving || !valid || !outletId}>{saving && <Loader2 className="h-5 w-5 animate-spin" />} {configured ? "Change PIN" : "Save PIN"}</Button>
        </div>
        <p className="mt-1.5 text-sm leading-5 text-ink-2">{configured === null ? "Checking…" : configured ? "A PIN is set. A new one replaces it." : "No PIN yet, so the kitchen screen cannot be opened with one."}</p>
        {msg && <Banner tone={msg.ok ? "good" : "stop"} className="mt-3">{msg.text}</Banner>}
      </form>
    </Card>
  )
}

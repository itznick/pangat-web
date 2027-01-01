import * as React from "react"
import { useSearchParams } from "react-router"
import { Check, Download, FileText, Loader2, Lock, RefreshCw } from "lucide-react"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { Button } from "@/components/ui/button"
import { FilterChips, ViewTabs } from "@/components/ui/chips"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty"
import { Banner, StatusBadge } from "@/components/ui/status"
import { toast } from "@/components/ui/toast"
import { api, errMsg } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/stores/useAuthStore"
import type { CheckoutConfig, SubscriptionPlan } from "@/types/domain"
import { featureLabel, fmtDate, inr, limitValue, STATUS_META, SUPPORT_WHATSAPP, useBilling } from "../billing"
import { rupees } from "../checkout"
import { BillingProfileCard } from "../components/BillingProfileCard"
import { InvoicePill, Row, StatusPill, UsageMeter } from "../components/BillingParts"
import { CheckoutDialog } from "../components/CheckoutDialog"

const TABS = ["overview", "plans", "invoices"] as const
type TabId = (typeof TABS)[number]

export function AdminSubscriptionPage() {
  const [params, setParams] = useSearchParams()
  const tab: TabId = TABS.find((t) => t === params.get("tab")) ?? "overview"
  const setTab = (t: TabId) => setParams({ tab: t }, { replace: true })
  const b = useBilling()
  const outlet = useAuthStore((s) => s.currentOutlet)
  const [interval, setInterval] = React.useState<"MONTHLY" | "YEARLY">("MONTHLY")

  const ask = (msg: string) => window.open(SUPPORT_WHATSAPP(`${msg} (${outlet?.name || "my outlet"})`), "_blank")
  const isOwner = useAuthStore((s) => s.user?.role === "SUPER_OWNER")
  const [busy, setBusy] = React.useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = React.useState(false)
  // Online payment is on only when the platform has Razorpay keys; until then plans are "requested" and the Pangat team follows up
  const [checkoutCfg, setCheckoutCfg] = React.useState<CheckoutConfig | null>(null)
  const [paying, setPaying] = React.useState<SubscriptionPlan | null>(null)
  React.useEffect(() => {
    let alive = true
    api.subscriptions.checkoutConfig().then((c) => { if (alive) setCheckoutCfg(c) }, () => { if (alive) setCheckoutCfg(null) })
    return () => { alive = false }
  }, [])
  const online = checkoutCfg?.enabled === true
  const cancelling = Boolean(b.details?.subscription?.cancelAtPeriodEnd)

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      setConfirmCancel(false)
      b.refresh()
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  /** Plan changes are confirmed by the Pangat team: the request lands in their queue and they contact the owner. */
  const choosePlan = (p: SubscriptionPlan) => (online ? setPaying(p) : void requestPlan(p))
  const requestPlan = (p: SubscriptionPlan) =>
    run(`plan-${p.id}`, () => api.subscriptions.requestChange(p.code, `Owner requested ${p.name}`), `Request sent. The Pangat team will contact you about ${p.name}.`)
  const plan = b.plan


  const visiblePlans = b.plans.filter((p) => p.billingInterval === interval)
  const hasYearly = b.plans.some((p) => p.billingInterval === "YEARLY")
  // T-012: an ended plan says when it ended and shows no upcoming payment
  const ended = b.status === "CANCELLED" || b.status === "EXPIRED"
  const autoPay = !ended && !cancelling && Boolean(b.details?.subscription?.razorpaySubscriptionId)
  const end = fmtDate(b.periodEnd, { day: "numeric", month: "long" })
  const discount = b.details?.discount
  const pending = b.details?.pendingCheckout
  const meta = STATUS_META[b.status]

  return (
    <PageShell>
      <PageHeader
        title="Plan and billing"
        sub={outlet?.name ? `What ${outlet.name} pays Pangat.` : undefined}
        actions={<Button variant="ghost" size="icon" onClick={b.refresh} disabled={b.loading} aria-label="Refresh" title="Refresh" className="bg-transparent"><RefreshCw className={cn("h-5 w-5", b.loading && "animate-spin")} /></Button>}
      />
      <div className="w-full flex-1 space-y-4 p-4 pb-16 sm:px-6">
        <ViewTabs label="Part of billing" value={tab} onChange={setTab} tabs={[{ value: "overview", label: "Your plan" }, { value: "plans", label: "All plans" }, { value: "invoices", label: "Invoices", count: b.invoices.length || undefined }]} />

        {b.loading && !b.details ? (
          <div role="status" aria-label="Loading your plan" className="grid grid-cols-1 gap-4 lg:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-64 animate-pulse rounded-3xl bg-surface-mid" />)}</div>
        ) : b.failed || !plan ? (
          <section className="rounded-3xl bg-surface-low"><EmptyState tone="stop" title="Your plan could not be loaded" action={<Button onClick={b.refresh}>Try again</Button>}>{b.error ?? "Check your internet and try again."}</EmptyState></section>
        ) : tab === "overview" ? (
          <>
            {(meta.tone === "bad" || b.status === "GRACE_PERIOD") && <Banner tone={b.status === "HALTED" || b.status === "EXPIRED" ? "stop" : "care"} title={b.status === "EXPIRED" ? "Your plan has ended" : b.status === "HALTED" ? "Your plan is on hold" : "Your payment did not go through"}>{meta.note}</Banner>}
            {!isOwner && <Banner tone="quiet" icon={Lock} title="Only the owner can change the plan">You can see it here.</Banner>}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <section className="rounded-3xl bg-surface-low p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-heading text-xl font-semibold leading-[26px]">{plan.name}</h2>
                    <StatusPill status={b.status} />
                  </div>
                  <p className="mt-3 font-heading text-[2rem] font-semibold leading-10">{plan.basePrice > 0 ? <>{inr(plan.pricing?.basePrice ?? plan.basePrice)}<span className="text-base font-normal text-ink-2"> a {plan.billingInterval === "YEARLY" ? "year" : "month"} + {plan.taxPercentage}% GST</span></> : "Free"}</p>
                  <dl className="mt-4 divide-y divide-line">
                    {ended ? (
                      <Fact name="Ended on">{fmtDate(b.periodEnd, { day: "numeric", month: "long", year: "numeric" })}</Fact>
                    ) : (
                      <>
                        <Fact name={b.status === "TRIAL" ? "Trial ends" : cancelling ? "Access until" : "Renews on"} note={b.daysLeft !== null ? `${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"} left` : undefined}>{end}</Fact>
                        {cancelling ? <Fact name="Payments"><span>Renewal is off</span></Fact> : b.status !== "TRIAL" && <Fact name="Next payment" note="With GST">{inr(plan.pricing?.totalPayable ?? plan.basePrice, 2)}</Fact>}
                      </>
                    )}
                    {discount && (
                      <Fact name={`Coupon ${discount.couponCode}`} note={discount.paymentsRemaining ? `For ${discount.paymentsRemaining} more payment${discount.paymentsRemaining === 1 ? "" : "s"}` : "For as long as you stay"}>Saves {inr(discount.listPrice - discount.discountedPrice, 2)}</Fact>
                    )}
                    <div>
                      <Row label="Payment method">{autoPay ? "Auto-pay with Razorpay" : <>Invoice or UPI{isOwner && !ended && <Button variant="ghost" className="-mr-4" onClick={() => ask("I'd like to set up autopay for my Pangat subscription.")}>Set up</Button>}</>}</Row>
                    </div>
                  </dl>
                  {cancelling && <Banner tone="care" className="mt-4" title={`Works until ${end}, then stops`}>Guests cannot order after that. Your records stay safe.</Banner>}
                  {pending && <Banner tone="hand" className="mt-4" title={`${pending.planName ?? "Your new plan"} starts on ${fmtDate(pending.startAt)}`}>{rupees(pending.totalPaise)} with GST. Nothing is taken before then.</Banner>}
                  <div className="mt-5 flex flex-wrap gap-2">
                    {isOwner && b.status === "ACTIVE" && cancelling && (
                      <Button disabled={busy === "resume"} onClick={() => void run("resume", () => api.subscriptions.resume().catch((e) => { if (online && /Plans tab/i.test(errMsg(e))) setTab("plans"); throw e }), "Your plan carries on.")}>
                        {busy === "resume" && <Loader2 className="h-5 w-5 animate-spin" />} Keep my plan
                      </Button>
                    )}
                    <Button variant={b.status === "ACTIVE" ? "secondary" : "default"} onClick={() => setTab("plans")}>{!isOwner ? "See all plans" : ended ? "Renew" : b.status === "ACTIVE" ? "Change plan" : "Choose a plan"}</Button>
                    {isOwner && b.status === "ACTIVE" && !cancelling && <Button variant="ghost" className="text-kokum" onClick={() => setConfirmCancel(true)}>Turn off renewal</Button>}
                  </div>
                </section>

                <section className="rounded-3xl bg-surface-low p-5 sm:p-6">
                  <h2 className="font-heading text-xl font-semibold leading-[26px]">What you get</h2>
                  <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">{plan.features.map((f) => <Tick key={f}>{featureLabel(f)}</Tick>)}</ul>
                </section>
              </div>

              <div className="space-y-4">
                <section className="rounded-3xl bg-surface-low p-5 sm:p-6">
                  <h2 className="font-heading text-xl font-semibold leading-[26px]">What you use</h2>
                  <div className="mt-4 space-y-5">
                    <UsageMeter label="Tables here" used={b.usage.tables} limit={b.usage.tableLimit} />
                    <UsageMeter label="Outlets" used={b.usage.outlets} limit={b.usage.outletLimit} />
                  </div>
                </section>
                <BillingProfileCard canEdit={isOwner} />
              </div>
            </div>
          </>
        ) : tab === "plans" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-base text-ink-2">Prices exclude {plan.taxPercentage}% GST. Change or stop at any time.</p>
              {hasYearly && <FilterChips label="How often you pay" value={interval} onChange={setInterval} chips={[{ value: "MONTHLY", label: "Monthly" }, { value: "YEARLY", label: "Yearly" }]} />}
            </div>

            {plan.code !== "PANGAT_TRIAL" && !b.plans.some((p) => p.id === plan.id) && (
              <Banner tone="quiet" title={`You are on ${plan.name}, a plan we no longer offer`}>Your price and everything in it stay the same until you choose another plan.</Banner>
            )}

            {visiblePlans.length === 0 ? (
              <section className="rounded-3xl bg-surface-low"><EmptyState title={`No ${interval.toLowerCase()} plans right now`} /></section>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {visiblePlans.map((p) => (
                  <PlanCard key={p.id} p={p} current={p.id === plan.id} busy={busy === `plan-${p.id}`} canChoose={isOwner} online={online} onChoose={() => choosePlan(p)} />
                ))}
              </div>
            )}

            {visiblePlans.length > 1 && (
              <section className="overflow-hidden rounded-3xl bg-surface-low">
                <h2 className="px-5 pt-5 font-heading text-xl font-semibold leading-[26px] sm:px-6">Side by side</h2>
                <div className="overflow-x-auto pb-2">
                  <table className="w-full min-w-[620px] text-left text-base">
                    <thead><tr><td className="px-5 py-3 sm:px-6" />{visiblePlans.map((p) => <th key={p.id} scope="col" className="px-4 py-3 font-semibold">{p.name}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line border-t border-line">
                      {([["Price without GST", (p) => inr(p.basePrice)], ["Outlets", (p) => limitValue(p.maxOutlets)], ["Tables in each outlet", (p) => limitValue(p.maxTablesPerOutlet)], ["People in each outlet", (p) => limitValue(p.maxStaffPerOutlet)]] as [string, (p: SubscriptionPlan) => string][]).map(([name, get]) => (
                        <tr key={name}><th scope="row" className="px-5 py-3 font-normal text-ink-2 sm:px-6">{name}</th>{visiblePlans.map((p) => <td key={p.id} className="px-4 py-3 tabular-nums">{get(p)}</td>)}</tr>
                      ))}
                      {[...new Set(visiblePlans.flatMap((p) => p.features))].map((f) => (
                        <tr key={f}>
                          <th scope="row" className="px-5 py-3 font-normal text-ink-2 sm:px-6">{featureLabel(f)}</th>
                          {visiblePlans.map((p) => <td key={p.id} className="px-4 py-3">{p.features.includes(f) ? <><Check className="h-5 w-5 text-leaf" strokeWidth={2.5} aria-hidden /><span className="sr-only">Yes</span></> : <span className="text-ink-2">No</span>}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-surface-low p-5 sm:p-6">
              <div>
                <h2 className="font-heading text-xl font-semibold leading-[26px]">More than five outlets?</h2>
                <p className="mt-1 text-base text-ink-2">Tell us how many. We will work out a price for you.</p>
              </div>
              <Button variant="secondary" onClick={() => ask("I'd like to talk about a plan for more than five outlets.")}>Message us</Button>
            </section>
          </>
        ) : (
          <section className="overflow-hidden rounded-3xl bg-surface-low">
            {b.invoices.length === 0 ? (
              <EmptyState icon={FileText} title="No invoices yet">They appear here after your first payment.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {b.invoices.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 sm:px-6">
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="text-base font-semibold leading-6">{inv.invoiceNumber}</p>
                      <p className="text-sm leading-5 text-ink-2">{fmtDate(inv.billingPeriodStart, { day: "numeric", month: "short" })} to {fmtDate(inv.billingPeriodEnd)}</p>
                    </div>
                    <InvoicePill status={inv.status} />
                    <div className="min-w-32 text-right max-sm:flex-1">
                      <p className="text-base font-semibold leading-6 tabular-nums">{inr(inv.totalAmount, 2)}</p>
                      <p className="text-sm leading-5 text-ink-2">{(inv.discountAmountPaise ?? 0) > 0 && `${rupees(inv.discountAmountPaise)} off with ${inv.couponCode}, `}{inr(inv.taxAmount, 2)} is GST</p>
                    </div>
                    {inv.invoicePdfUrl
                      ? <a href={inv.invoicePdfUrl} target="_blank" rel="noreferrer" aria-label={`Download ${inv.invoiceNumber}`} title="Download" className="grid h-11 w-11 place-items-center rounded-full text-leaf hover:bg-surface-high"><Download className="h-5 w-5" /></a>
                      : <Button variant="ghost" onClick={() => ask(`Please send me a PDF copy of invoice ${inv.invoiceNumber}.`)}>Ask for a PDF</Button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Turn off renewal?</DialogTitle>
            <DialogDescription>Everything works until {end}, then guests cannot order. You can switch it back on any time before that, and your records stay safe.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>Keep my plan</Button>
            <Button variant="destructive" disabled={busy === "cancel"} onClick={() => void run("cancel", () => api.subscriptions.cancel(), `Renewal is off. Everything works until ${end}.`)}>{busy === "cancel" && <Loader2 className="h-5 w-5 animate-spin" />} Turn it off</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {paying && <CheckoutDialog plan={paying} onClose={() => setPaying(null)} onDone={() => b.refresh()} />}
    </PageShell>
  )
}

const Fact = ({ name, note, children }: { name: string; note?: string; children: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-4 py-3">
    <dt className="text-base leading-6 text-ink-2">{name}</dt>
    <dd className="text-right text-base font-semibold leading-6">{children}{note && <span className="block text-sm font-normal leading-5 text-ink-2">{note}</span>}</dd>
  </div>
)

const Tick = ({ children }: { children: React.ReactNode }) => <li className="flex gap-2.5 text-base leading-6"><Check className="mt-0.5 h-5 w-5 shrink-0 text-leaf" strokeWidth={2.5} aria-hidden /><span>{children}</span></li>

function PlanCard({ p, current, onChoose, busy, canChoose, online }: { p: SubscriptionPlan; current: boolean; onChoose: () => void; busy?: boolean; canChoose?: boolean; online?: boolean }) {
  return (
    <section className={cn("flex flex-col rounded-3xl bg-surface-low p-5 sm:p-6", current && "ring-[3px] ring-inset ring-leaf")}>
      <div className="flex min-h-8 items-start justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold leading-[26px]">{p.name}</h2>
        {current && <StatusBadge tone="good">Your plan</StatusBadge>}
      </div>
      <p className="mt-3 font-heading text-[2rem] font-semibold leading-10">{inr(p.pricing?.basePrice ?? p.basePrice)}</p>
      <p className="text-sm text-ink-2">a {p.billingInterval === "YEARLY" ? "year" : "month"}, {inr(p.pricing?.totalPayable ?? p.basePrice, 2)} with GST</p>
      {p.description && <p className="mt-3 text-[15px] leading-[22px] text-ink-2">{p.description}</p>}
      <ul className="mb-6 mt-4 space-y-2">
        <Tick>{limitValue(p.maxOutlets)} outlet{p.maxOutlets === 1 ? "" : "s"}, {limitValue(p.maxTablesPerOutlet).toLowerCase()} tables{p.maxOutlets === 1 ? "" : " in each"}</Tick>
        {p.features.map((f) => <Tick key={f}>{featureLabel(f)}</Tick>)}
      </ul>
      {!current && (
        <Button variant="secondary" className="mt-auto w-full" onClick={onChoose} disabled={busy || !canChoose} title={!canChoose ? "Only the owner can change the plan" : undefined}>
          {busy && <Loader2 className="h-5 w-5 animate-spin" />} {online ? `Choose ${p.name}` : "Request this plan"}
        </Button>
      )}
    </section>
  )
}

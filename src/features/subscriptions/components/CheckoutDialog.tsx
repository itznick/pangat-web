import * as React from "react"
import { Check, Loader2, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { useAuthStore } from "@/stores/useAuthStore"
import type { CheckoutQuote, CheckoutStatus, SubscriptionPlan } from "@/types/domain"
import { fmtDate } from "../billing"
import { couponSummary, intervalWord, rupees, successText, whenCharged } from "../checkout"
import { payWithRazorpay } from "../razorpay"

type Phase = "review" | "paying" | "confirming" | "done"

/**
 * Pay for a plan. The price shown here is whatever the server quotes (plan row + coupon row + GST); the browser never sends an amount.
 * A plan only switches on after the server has confirmed the money, so this dialog waits for that and says what is happening.
 */
export function CheckoutDialog({ plan, onClose, onDone }: { plan: SubscriptionPlan; onClose: () => void; onDone: () => void }) {
  const user = useAuthStore((s) => s.user)
  const [phase, setPhase] = React.useState<Phase>("review")
  const [quote, setQuote] = React.useState<CheckoutQuote | null>(null)
  const [quoteError, setQuoteError] = React.useState<string | null>(null)
  const [code, setCode] = React.useState("")
  const [applied, setApplied] = React.useState<string | null>(null)
  const [couponError, setCouponError] = React.useState<string | null>(null)
  const [working, setWorking] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<CheckoutStatus | null>(null)
  const alive = React.useRef(true)
  const busy = phase === "paying" || phase === "confirming"
  const closeIfIdle = () => { if (!busy) onClose() }

  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const load = React.useCallback(async (coupon?: string) => {
    setWorking(true)
    setCouponError(null)
    setQuoteError(null)
    try {
      const q = await api.subscriptions.checkoutQuote(plan.code, coupon)
      if (!alive.current) return
      setQuote(q)
      setApplied(coupon ?? null)
    } catch (e) {
      if (!alive.current) return
      // a bad coupon keeps the previous price on screen; a bad plan has nothing to show
      if (coupon) setCouponError(errMsg(e))
      else setQuoteError(errMsg(e))
    } finally {
      if (alive.current) setWorking(false)
    }
  }, [plan.code])

  // first price, before any coupon
  React.useEffect(() => {
    let live = true
    api.subscriptions.checkoutQuote(plan.code).then(
      (q) => { if (live) setQuote(q) },
      (e) => { if (live) setQuoteError(errMsg(e)) },
    )
    return () => { live = false }
  }, [plan.code])

  const pay = async () => {
    setError(null)
    setPhase("paying")
    try {
      const session = await api.subscriptions.createCheckout(plan.code, applied ?? undefined)
      const paid = await payWithRazorpay(
        { key: session.keyId, subscription_id: session.razorpaySubscriptionId, name: session.name, description: session.description, prefill: { name: user?.name, email: user?.email } },
        (m) => { if (alive.current) setError(m) },
      )
      if (!alive.current) return
      setPhase("confirming")
      setError(null)
      let status = await api.subscriptions.verifyCheckout(paid)
      // the bank's confirmation can lag a little behind the window closing: ask again for up to a minute
      for (let i = 0; i < 20 && alive.current && !status.activated && !status.scheduled; i++) {
        await new Promise((r) => setTimeout(r, 3000))
        status = await api.subscriptions.checkoutStatus(session.checkoutId)
      }
      if (!alive.current) return
      setResult(status)
      setPhase("done")
      onDone()
      toast.success(successText(status, (d) => fmtDate(d)))
    } catch (e) {
      if (!alive.current) return
      setPhase("review")
      const msg = e instanceof Error ? e.message : errMsg(e)
      if (msg !== "dismissed") setError(errMsg(e))
    }
  }

  const q = quote
  const summary = q ? couponSummary(q) : null

  return (
    <Dialog open onOpenChange={closeIfIdle}>
      <DialogContent aria-label={`Buy ${plan.name}`}>
        {phase === "done" && result ? (
          <EmptyState tone="good" icon={Check} title={result.activated ? `${plan.name} is on` : result.scheduled ? "All set" : "Payment received"} action={<Button onClick={onClose}>Done</Button>}>{successText(result, (d) => fmtDate(d))}</EmptyState>
        ) : phase === "confirming" ? (
          <div role="status"><EmptyState tone="turn" icon={Loader2} title="Confirming with your bank">Please keep this page open. It takes a few seconds.</EmptyState></div>
        ) : quoteError ? (
          <>
            <DialogHeader><DialogTitle>{plan.name}</DialogTitle></DialogHeader>
            <Banner tone="stop" title="This plan cannot be bought right now">{quoteError}</Banner>
            <DialogFooter><Button variant="secondary" onClick={onClose}>Close</Button></DialogFooter>
          </>
        ) : !q ? (
          <p role="status" className="flex items-center justify-center gap-2 py-16 text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Working out your price…</p>
        ) : (
          <>
            <DialogHeader><DialogTitle>{plan.name}, every {intervalWord(q.plan.billingInterval)}</DialogTitle></DialogHeader>
            <dl className="divide-y divide-line">
              <Line label={plan.name} value={rupees(q.listBasePaise)} />
              {q.discountPaise > 0 && <Line label={`Coupon ${q.coupon?.code}`} value={`−${rupees(q.discountPaise)}`} />}
              <Line label={`GST ${q.taxPercentage}%`} value={rupees(q.taxPaise)} />
              <div className="flex items-baseline justify-between gap-4 py-3.5">
                <dt className="text-base font-semibold">{q.chargedNow ? "Pay now" : `Each ${intervalWord(q.plan.billingInterval)}`}</dt>
                <dd className="font-heading text-2xl font-semibold tabular-nums">{rupees(q.totalPaise)}</dd>
              </div>
            </dl>
            <p className="text-[15px] leading-[22px] text-ink-2">{whenCharged(q, (d) => fmtDate(d))} It renews every {intervalWord(q.plan.billingInterval)} until you turn it off.</p>

            {!applied ? (
              <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void load(code.trim()) }}>
                <Field label="Coupon" optional htmlFor="coupon" error={couponError}>
                  <div className="flex gap-2">
                    <Input id="coupon" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCouponError(null) }} autoComplete="off" spellCheck={false} maxLength={40} aria-invalid={Boolean(couponError)} className="min-w-0 flex-1 uppercase" />
                    <Button type="submit" variant="secondary" className="h-12" disabled={!code.trim() || working || busy}>{working && <Loader2 className="h-5 w-5 animate-spin" />} Apply</Button>
                  </div>
                </Field>
              </form>
            ) : (
              <Banner tone="good" className="mt-5" title={summary ?? "Coupon added"} actions={<Button type="button" variant="ghost" onClick={() => { setCode(""); void load() }} disabled={busy}>Remove</Button>} />
            )}

            {error && <Banner tone="stop" className="mt-4" title="The plan was not bought">{error}</Banner>}

            <DialogFooter>
              <Button variant="ghost" onClick={closeIfIdle} disabled={busy}>Not now</Button>
              <Button onClick={() => void pay()} disabled={busy || working}>
                {phase === "paying" ? <><Loader2 className="h-5 w-5 animate-spin" /> Waiting for the payment window…</> : <><Lock className="h-5 w-5" /> {q.chargedNow ? `Pay ${rupees(q.totalPaise)}` : "Set up payment"}</>}
              </Button>
            </DialogFooter>
            <p className="mt-4 text-sm leading-5 text-ink-2">You pay on Razorpay. We never see your card or UPI details.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-4 py-3 text-base"><dt className="text-ink-2">{label}</dt><dd className="tabular-nums">{value}</dd></div>
)

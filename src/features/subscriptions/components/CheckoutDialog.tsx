import * as React from "react"
import { createPortal } from "react-dom"
import { BadgePercent, Check, Loader2, ShieldCheck, X } from "lucide-react"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { useModal } from "@/hooks/useModal"
import { useAuthStore } from "@/stores/useAuthStore"
import { cn } from "@/lib/utils"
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
  const modalRef = useModal(true, closeIfIdle)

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

  return createPortal(
    <div ref={modalRef} role="dialog" aria-modal="true" aria-label={`Subscribe to ${plan.name}`} className="lp fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-3 sm:items-center sm:p-6">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={closeIfIdle} />
      <div className="relative my-auto w-full max-w-[520px] overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#0c0c0f] shadow-[0_40px_120px_-20px_rgba(0,0,0,0.95)]">
        <div className="flex items-start justify-between gap-4 p-6 pb-3">
          <div>
            <p className="text-[13px] text-zinc-500">Subscribe to</p>
            <h2 className="font-heading text-[1.5rem] font-semibold tracking-tight text-white">{plan.name}</h2>
          </div>
          <button onClick={closeIfIdle} disabled={busy} className="rounded-full p-2 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="px-6 pb-6">
          {phase === "done" && result ? (
            <div className="py-8 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300"><Check className="h-6 w-6" strokeWidth={3} /></span>
              <p className="mt-4 text-[15px] leading-relaxed text-zinc-200">{successText(result, (d) => fmtDate(d))}</p>
              <button onClick={onClose} className="lp-btn lp-btn-primary mt-6 !h-11 !px-8 !text-sm">Done</button>
            </div>
          ) : quoteError ? (
            <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/[0.06] p-4 text-sm text-rose-100">{quoteError}</p>
          ) : !q ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Calculating your price…</div>
          ) : (
            <>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-1 text-[14px]">
                <Line label={`${plan.name} · per ${intervalWord(q.plan.billingInterval)}`} value={rupees(q.listBasePaise)} />
                {q.discountPaise > 0 && <Line label={`Coupon ${q.coupon?.code}`} value={`− ${rupees(q.discountPaise)}`} tone="good" />}
                <Line label={q.isIntraState ? `GST ${q.taxPercentage}% (CGST + SGST)` : `GST ${q.taxPercentage}% (IGST)`} value={rupees(q.taxPaise)} muted />
                <div className="flex items-baseline justify-between border-t border-white/[0.08] py-3.5">
                  <span className="font-medium text-white">{q.chargedNow ? "Pay today" : `Per ${intervalWord(q.plan.billingInterval)}`}</span>
                  <span className="text-[1.35rem] font-semibold tabular-nums text-white">{rupees(q.totalPaise)}</span>
                </div>
              </div>
              {summary && <p className="mt-2 flex items-center gap-1.5 text-[13px] text-emerald-300"><BadgePercent className="h-4 w-4" /> {summary}</p>}
              <p className="mt-3 text-[13px] leading-relaxed text-zinc-400">{whenCharged(q, (d) => fmtDate(d))} It renews automatically each {intervalWord(q.plan.billingInterval)} until you turn renewal off.</p>

              {!applied ? (
                <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void load(code.trim()) }}>
                  <label htmlFor="coupon" className="text-[12.5px] text-zinc-500">Have a coupon?</label>
                  <div className="mt-1 flex gap-2">
                    <input id="coupon" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCouponError(null) }} placeholder="Enter code" autoComplete="off" spellCheck={false} maxLength={40}
                      className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 font-mono text-[14px] uppercase tracking-wide text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-600 focus:border-emerald-400/50 focus:outline-none" />
                    <button type="submit" disabled={!code.trim() || working || busy} className="lp-btn lp-btn-ghost !h-11 !px-5 !text-sm">{working ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}</button>
                  </div>
                  {couponError && <p role="alert" className="mt-1.5 text-[13px] text-rose-300">{couponError}</p>}
                </form>
              ) : (
                <button type="button" onClick={() => { setCode(""); void load() }} disabled={busy} className="mt-3 text-[13px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline">Remove coupon</button>
              )}

              {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/[0.06] px-4 py-3 text-[13px] text-rose-100">{error}</p>}

              <button onClick={() => void pay()} disabled={busy || working} className="lp-btn lp-btn-primary mt-5 !h-12 w-full !text-[15px]">
                {phase === "paying" ? <><Loader2 className="h-4 w-4 animate-spin" /> Waiting for the payment window…</>
                  : phase === "confirming" ? <><Loader2 className="h-4 w-4 animate-spin" /> Confirming your payment…</>
                  : q.chargedNow ? `Pay ${rupees(q.totalPaise)}` : "Set up payment"}
              </button>
              {phase === "confirming" && <p className="mt-2 text-center text-[12.5px] text-zinc-500">Please keep this window open. This usually takes a few seconds.</p>}
              <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-zinc-600"><ShieldCheck className="h-3.5 w-3.5" /> Secure payment by Razorpay. We never see your card or UPI details.</p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

function Line({ label, value, tone, muted }: { label: string; value: string; tone?: "good"; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] py-3 last:border-0">
      <span className={cn(muted ? "text-zinc-500" : "text-zinc-300")}>{label}</span>
      <span className={cn("tabular-nums", tone === "good" ? "text-emerald-300" : muted ? "text-zinc-500" : "text-white")}>{value}</span>
    </div>
  )
}

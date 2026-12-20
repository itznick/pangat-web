import * as React from "react"
import { Loader2, ShieldCheck } from "lucide-react"
import { api, errMsg } from "@/lib/api"
import { payOrderWithRazorpay } from "@/features/subscriptions/razorpay"

/**
 * "Pay securely online" for an order that is open and unpaid, shown only when the server says the outlet takes online payment.
 * The price is whatever the server holds for the order; this card sends only the order id and the guest's private tracking token.
 * The order turns "paid" only after the server has confirmed the payment with Razorpay, so this waits for that and says what is happening.
 */
export function PayOnlineCard({ orderId, token, total, onPaid }: { orderId: string; token: string; total: number; onPaid: () => void }) {
  const [phase, setPhase] = React.useState<"idle" | "paying" | "confirming" | "waiting">("idle")
  const [error, setError] = React.useState<string | null>(null)
  const alive = React.useRef(true)
  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const pay = async () => {
    setError(null)
    setPhase("paying")
    try {
      const s = await api.payments.startOnline(orderId, token)
      const paid = await payOrderWithRazorpay(
        { key: s.keyId, order_id: s.razorpayOrderId, amount: s.amountPaise, currency: s.currency, name: s.name, description: s.description, prefill: s.prefill },
        (m) => { if (alive.current) setError(m) },
      )
      if (!alive.current) return
      setPhase("confirming")
      setError(null)
      let r = await api.payments.verifyOnline(orderId, token, paid)
      // the bank's confirmation can lag a moment behind the window closing
      for (let i = 0; i < 10 && alive.current && !r.paid && r.pending; i++) {
        await new Promise((res) => setTimeout(res, 3000))
        r = await api.payments.verifyOnline(orderId, token, paid)
      }
      if (!alive.current) return
      if (r.paid) {
        setPhase("idle")
        onPaid()
      } else if (r.pending) {
        setPhase("waiting") // Razorpay will tell us; the order page updates by itself
      } else {
        setPhase("idle")
        setError(r.message || "We could not confirm that payment. If money was taken it will be refunded automatically.")
      }
    } catch (e) {
      if (!alive.current) return
      setPhase("idle")
      const m = e instanceof Error ? e.message : ""
      if (m !== "dismissed") setError(errMsg(e))
    }
  }

  const busy = phase === "paying" || phase === "confirming"
  return (
    <div className="bg-sky-950/20 border border-sky-500/40 rounded-2xl p-4 space-y-3 shadow-lg" role="group" aria-label="Pay online">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold text-sky-300 uppercase tracking-wider">Pay online</span>
        <span className="text-xs font-bold text-sky-300 bg-sky-400/10 px-2.5 py-0.5 rounded-full border border-sky-400/20">₹{total.toFixed(2)}</span>
      </div>
      <p className="text-xs text-zinc-400 leading-relaxed">Pay now with UPI, card or netbanking. Your order is marked paid as soon as the payment is confirmed.</p>
      {phase === "waiting" && <p role="status" className="text-xs text-amber-200">Your payment is being confirmed. This page updates by itself, so you do not need to pay again.</p>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      <button
        onClick={() => void pay()}
        disabled={busy || phase === "waiting"}
        className="w-full h-11 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 hover:from-sky-500 hover:to-sky-400 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-sky-600/20 border border-sky-500/50 transition-all active:scale-[0.98]"
      >
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {phase === "paying" ? "Opening payment…" : "Confirming your payment…"}</> : <>Pay ₹{total.toFixed(2)} securely</>}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500"><ShieldCheck className="h-3.5 w-3.5" /> Secure payment by Razorpay. The restaurant never sees your card or UPI details.</p>
    </div>
  )
}

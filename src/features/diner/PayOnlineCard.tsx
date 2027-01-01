import * as React from "react"
import { Loader2, ShieldCheck } from "lucide-react"
import { Banner } from "@/components/ui/status"
import { Button } from "@/components/ui/button"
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
    <div className="space-y-4 rounded-3xl bg-surface-low p-5" role="group" aria-label="Pay online">
      <div>
        <h2 className="font-heading text-xl font-semibold leading-[26px]">Pay ₹{total.toFixed(2)} now</h2>
        <p className="mt-1 text-base leading-6 text-ink-2">UPI, card or netbanking. Your order is marked paid by itself.</p>
      </div>
      {phase === "waiting" && <Banner tone="hand" title="Confirming your payment">This page updates by itself. You do not need to pay again.</Banner>}
      {error && <Banner tone="stop">{error}</Banner>}
      <Button type="button" size="lg" onClick={() => void pay()} disabled={busy || phase === "waiting"} className="w-full">
        {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> {phase === "paying" ? "Opening payment…" : "Confirming your payment…"}</> : <>Pay ₹{total.toFixed(2)} online</>}
      </Button>
      <p className="flex items-start gap-2 text-sm leading-5 text-ink-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> Safe payment by Razorpay. The restaurant never sees your card or UPI details.</p>
    </div>
  )
}

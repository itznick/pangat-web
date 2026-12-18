import * as React from "react"
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, ShieldCheck } from "lucide-react"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"
import type { PaymentAccountStatus } from "@/types/domain"
import { Card, Switch } from "./parts"
import { activationLabel, CONNECT_STEPS } from "./onlinePayments"

const TONE = { good: "text-emerald-300", warn: "text-amber-200", bad: "text-rose-300", muted: "text-zinc-400" } as const

/**
 * The owner connects THEIR OWN Razorpay account here (Razorpay Technology Partner OAuth). Razorpay hosts the sign-in and KYC; Pangat
 * receives only a permission token. Guests then pay into the owner's Razorpay account and the money settles to the owner's bank.
 */
export function OnlinePaymentsCard({ isOwner, canManage, online, onToggle, refreshKey }: { isOwner: boolean; canManage: boolean; online: boolean; onToggle: (v: boolean) => void; refreshKey?: number }) {
  const [acc, setAcc] = React.useState<PaymentAccountStatus | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"connect" | "disconnect" | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = React.useState(false)

  React.useEffect(() => {
    let live = true
    api.payments.account().then(
      (a) => { if (live) { setAcc(a); setLoadError(null) } },
      (e) => { if (live) setLoadError(errMsg(e)) },
    )
    return () => { live = false }
  }, [refreshKey])

  const connect = async () => {
    setBusy("connect")
    try {
      const r = await api.payments.connect()
      window.location.assign(r.authorizeUrl) // Razorpay's page: sign in / sign up, KYC, approve
    } catch (e) {
      toast.error(errMsg(e))
      setBusy(null)
    }
  }
  const disconnect = async () => {
    setBusy("disconnect")
    try {
      setAcc(await api.payments.disconnect())
      onToggle(false)
      setConfirmDisconnect(false)
      toast.success("Razorpay disconnected. Guests are no longer offered online payment.")
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  if (loadError) return <Card title="Online payments" desc="Let guests pay by UPI, card or netbanking straight into your own Razorpay account."><p role="alert" className="text-[13px] text-rose-300">{loadError}</p></Card>
  if (!acc) return <Card title="Online payments"><div className="flex items-center gap-2 text-[13px] text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Checking…</div></Card>

  const act = activationLabel(acc.activationStatus)
  return (
    <Card title="Online payments" desc="Let guests pay by UPI, card or netbanking straight into your own Razorpay account. The money settles to your bank by Razorpay; Pangat never holds it.">
      {!acc.platformReady ? (
        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[13px] text-zinc-400">Online payments are being set up by Pangat and will appear here soon. UPI and counter payments keep working in the meantime.</p>
      ) : !acc.connected ? (
        <div className="space-y-4">
          {acc.status === "REVOKED" || acc.status === "ERROR" ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13px] text-amber-100"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {acc.lastError || "Your Razorpay connection ended."} Connect again to start taking online payments.</p>
          ) : null}
          <ol className="space-y-2 text-[13.5px] text-zinc-300">
            {CONNECT_STEPS.map((s, i) => (
              <li key={s} className="flex gap-3"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-semibold text-zinc-200">{i + 1}</span><span>{s}</span></li>
            ))}
          </ol>
          {isOwner ? (
            <button type="button" onClick={() => void connect()} disabled={busy !== null} className="lp-btn lp-btn-primary !h-11 !px-5 !text-sm">
              {busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />} Connect Razorpay
            </button>
          ) : (
            <p className="text-[13px] text-zinc-500">Only the owner can connect a Razorpay account.</p>
          )}
          <p className="flex items-center gap-1.5 text-[12px] text-zinc-600"><ShieldCheck className="h-3.5 w-3.5" /> Pangat stores only a revocable permission token, encrypted. You can remove access any time from here or from your Razorpay dashboard.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-[14px] font-medium text-white"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Razorpay account <span className="font-mono text-[13px] text-zinc-300">{acc.accountId}</span></p>
              <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", acc.mode === "live" ? "border-emerald-400/30 text-emerald-300" : "border-amber-300/30 text-amber-200")}>{acc.mode === "live" ? "Live" : "Test mode: no real money"}</span>
            </div>
            <p className={cn("mt-1.5 text-[13px]", TONE[act.tone])}>{act.label}</p>
            {acc.reason && <p role="status" className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">{acc.reason}</p>}
          </div>
          <Switch
            checked={online}
            onChange={onToggle}
            label="Accept online payments at this outlet"
            desc={canManage ? (acc.usable ? "Guests see a “Pay online” option at checkout and on their order page. Their order is marked paid automatically." : "You can switch this on now; guests are offered it as soon as your Razorpay account is ready.") : "Only the owner or a manager can change this."}
          />
          {isOwner && (
            <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-4">
              {acc.needsReconnect && <button type="button" onClick={() => void connect()} disabled={busy !== null} className="lp-btn lp-btn-primary !h-10 !px-4 !text-[13px]">{busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />} Reconnect Razorpay</button>}
              {!confirmDisconnect ? (
                <button type="button" onClick={() => setConfirmDisconnect(true)} className="text-[13px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline">Disconnect Razorpay</button>
              ) : (
                <span role="alertdialog" aria-label="Disconnect Razorpay" className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-300">
                  Guests will no longer be offered online payment at any outlet.
                  <button type="button" onClick={() => void disconnect()} disabled={busy !== null} className="rounded-lg bg-rose-500 px-3 py-1.5 text-white hover:bg-rose-400 disabled:opacity-60">{busy === "disconnect" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Yes, disconnect"}</button>
                  <button type="button" onClick={() => setConfirmDisconnect(false)} className="px-2 py-1.5 text-zinc-400 hover:text-white">Keep</button>
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

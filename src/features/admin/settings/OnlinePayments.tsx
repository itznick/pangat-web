import * as React from "react"
import { ExternalLink, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Banner, StatusBadge } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import type { PaymentAccountStatus } from "@/types/domain"
import { Card, Switch } from "./parts"
import { activationLabel, CONNECT_STEPS } from "./onlinePayments"

const TONE = { good: "good", warn: "care", bad: "stop", muted: "quiet" } as const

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

  const title = "Your Razorpay account"
  if (loadError) return <Card title={title}><Banner tone="stop" title="This could not be loaded">{loadError}</Banner></Card>
  if (!acc) return <Card title={title}><p role="status" className="flex items-center gap-2 text-[15px] text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Checking…</p></Card>

  const act = activationLabel(acc.activationStatus)
  return (
    <Card title={title} desc="Guests pay by UPI, card or netbanking, straight into your own account. Pangat never holds your money.">
      {!acc.platformReady ? (
        <Banner tone="hand" title="Online payment is coming soon">Pangat is setting it up. UPI and counter payments work as before.</Banner>
      ) : !acc.connected ? (
        <>
          {(acc.status === "REVOKED" || acc.status === "ERROR") && <Banner tone="care" title={acc.lastError || "Your Razorpay connection ended"}>Connect again to start taking online payments.</Banner>}
          <ol className="space-y-3">
            {CONNECT_STEPS.map((s, i) => (
              <li key={s} className="flex gap-3 text-base leading-6"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mist text-[15px] font-semibold text-on-mist">{i + 1}</span><span className="max-w-[62ch]">{s}</span></li>
            ))}
          </ol>
          {isOwner ? (
            <Button type="button" onClick={() => void connect()} disabled={busy !== null}>{busy === "connect" ? <Loader2 className="h-5 w-5 animate-spin" /> : <ExternalLink className="h-5 w-5" />} Connect Razorpay</Button>
          ) : (
            <p className="text-[15px] text-ink-2">Only the owner can connect a Razorpay account.</p>
          )}
          <p className="max-w-[62ch] text-sm leading-5 text-ink-2">Pangat keeps only a permission, locked with encryption. You can take it away here or in Razorpay at any time.</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 basis-52 break-words text-base font-semibold">{acc.accountId}{acc.reason && <span role="status" className="block text-[15px] font-normal leading-[22px] text-ink-2">{acc.reason}</span>}</p>
            <StatusBadge tone={TONE[act.tone]}>{act.label}</StatusBadge>
            {acc.mode !== "live" && <StatusBadge tone="care">Test mode, no real money</StatusBadge>}
          </div>
          <Switch
            checked={online}
            onChange={onToggle}
            label="Take online payments at this outlet"
            desc={canManage ? (acc.usable ? "Guests see “Pay online” at checkout. Their order is marked paid by itself." : "You can switch this on now. Guests see it as soon as Razorpay says your account is ready.") : "Only the owner or a manager can change this."}
          />
          {isOwner && (confirmDisconnect ? (
            <Banner tone="care" title="Disconnect Razorpay?" actions={<>
              <Button type="button" variant="ghost" onClick={() => setConfirmDisconnect(false)}>Keep it</Button>
              <Button type="button" variant="destructive" onClick={() => void disconnect()} disabled={busy !== null}>{busy === "disconnect" && <Loader2 className="h-5 w-5 animate-spin" />} Disconnect</Button>
            </>}>Guests will not be offered online payment at any of your outlets.</Banner>
          ) : (
            <div className="flex flex-wrap gap-2">
              {acc.needsReconnect && <Button type="button" onClick={() => void connect()} disabled={busy !== null}>{busy === "connect" ? <Loader2 className="h-5 w-5 animate-spin" /> : <ExternalLink className="h-5 w-5" />} Connect again</Button>}
              <Button type="button" variant="ghost" onClick={() => setConfirmDisconnect(true)} className="-ml-4 text-kokum">Disconnect</Button>
            </div>
          ))}
        </>
      )}
    </Card>
  )
}

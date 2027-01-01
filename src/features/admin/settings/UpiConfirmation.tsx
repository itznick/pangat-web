import * as React from "react"
import { Loader2, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChoiceMark, choiceRow } from "@/components/ui/choice"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { useAdminStore } from "@/stores/useAdminStore"
import { toast } from "@/components/ui/toast"
import { upiState } from "./upiState"

/**
 * Owner-only confirmation that the UPI ID belongs to the business. A correctly formatted ID is not proof of ownership: until the owner
 * confirms, guests are NOT offered UPI. Changing the ID clears the confirmation. The recommended proof is a ₹1 test payment.
 */
export function UpiConfirmation({ savedVpa, typedVpa, confirmedAt, outletId, isOwner }: { savedVpa: string; typedVpa: string; confirmedAt?: string | null; outletId: string; isOwner: boolean }) {
  const [ack, setAck] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const state = upiState({ saved: savedVpa, typed: typedVpa, confirmedAt })

  const confirm = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await api.restaurants.confirmUpi(outletId, savedVpa)
      useAdminStore.setState((s) => ({ restaurant: { ...s.restaurant, upiVpaConfirmedAt: r.confirmedAt } }))
      toast.success("UPI ID confirmed")
      setAck(false)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (state === "none") return <p className="text-[15px] leading-[22px] text-ink-2">No UPI ID yet, so guests are not offered UPI. They can still pay at the counter.</p>
  if (state === "unsaved") return <Banner tone="care" title="Save first, then confirm the new UPI ID">Guests are not offered UPI until it is confirmed.</Banner>
  if (state === "confirmed") {
    return (
      <Banner tone="good" title={`Confirmed on ${new Date(confirmedAt as string).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`}>
        Guests see this ID when UPI is on under Order types and payments. A bill is marked paid only when your cashier has seen the money arrive.
      </Banner>
    )
  }
  return (
    <div className="space-y-4" role="group" aria-label="Confirm UPI ID">
      <Banner tone="care" icon={Smartphone} title="UPI is off for guests until you confirm this ID">
        A correct-looking ID can belong to someone else. Send ₹1 to it from your own phone and check that it reaches you.
      </Banner>
      {isOwner ? (
        <>
          <label className={choiceRow(ack)}>
            <input type="checkbox" className="sr-only" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <ChoiceMark on={ack} many />
            <span className="min-w-0 break-words text-base"><b className="font-semibold">{savedVpa}</b> is mine, and the ₹1 reached me</span>
          </label>
          {err && <Banner tone="stop">{err}</Banner>}
          <Button type="button" disabled={!ack || busy} onClick={() => void confirm()}>{busy && <Loader2 className="h-5 w-5 animate-spin" />} Confirm UPI ID</Button>
        </>
      ) : (
        <p className="text-[15px] text-ink-2">Only the owner can confirm the UPI ID.</p>
      )}
    </div>
  )
}

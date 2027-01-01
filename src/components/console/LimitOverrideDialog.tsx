import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Loader2 } from "lucide-react"
import { Banner } from "@/components/ui/status"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { ApiError, errMsg } from "@/lib/api"
import { useAuthStore } from "@/stores/useAuthStore"

export const OVERRIDE_REASON_MIN = 10

/** True when the failure is a plan-limit refusal of the given kind (the API says so with a code and structured details). */
export function isLimitRefusal(err: unknown, kind: "tables" | "staff" | "outlets"): err is ApiError {
  return err instanceof ApiError && err.code === "PLAN_LIMIT_REACHED" && err.details?.limitKind === kind
}

/**
 * Who is offered the control: a signed-in platform administrator whose role holds "subscriptions.manage".
 * This only decides what to SHOW. The API re-checks the permission, the reason length and writes the audit record; an owner or an
 * unauthorised administrator who sent the field anyway would be refused (403).
 */
export function useCanOverrideLimits(): boolean {
  const user = useAuthStore((s) => s.user)
  return Boolean(user?.isPlatformAdmin && (user.platformPermissions ?? []).includes("subscriptions.manage"))
}

interface Props {
  open: boolean
  onClose: () => void
  /** What is about to exceed the plan, in words (e.g. "Table T05 would be the 5th table; the plan allows 4"). */
  what: string
  /** Sends the request with the reason; throw to show the failure inside the dialog. */
  onConfirm: (reason: string) => Promise<void>
}

/** Confirmation for an audited exception to a plan limit: needs a reason of at least 10 characters and an explicit acknowledgement. */
export function LimitOverrideDialog({ open, onClose, what, onConfirm }: Props) {
  const [reason, setReason] = React.useState("")
  const [ack, setAck] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  useOnChange(open, (isOpen) => {
    if (isOpen) { setReason(""); setAck(false); setBusy(false); setError(null) }
  })
  const valid = reason.trim().length >= OVERRIDE_REASON_MIN && ack

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(reason.trim())
      onClose()
    } catch (err) {
      setError(errMsg(err, "The override was not applied."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Go over the plan limit?</DialogTitle>
          <DialogDescription>{what}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" aria-label="Plan limit override">
          <Banner tone="care">This is more than they pay for. Your name, your reason, the limit, what they use now and what you asked for are saved in the audit log.</Banner>
          <label className="block text-[15px] font-semibold text-ink">
            Reason (at least {OVERRIDE_REASON_MIN} characters)
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Wedding season, agreed with the founder"
              className="mt-1.5 w-full text-base font-normal"
              data-testid="override-reason"
            />
          </label>
          <p className={`text-sm ${reason.trim().length >= OVERRIDE_REASON_MIN ? "text-leaf" : "text-ink-2"}`}>{reason.trim().length} of {OVERRIDE_REASON_MIN} letters</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="h-5 w-5 shrink-0 accent-leaf" data-testid="override-ack" />
            I know this goes over their plan.
          </label>
          {error && <div role="alert"><Banner tone="stop">{error}</Banner></div>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Not now</Button>
            <Button type="submit" disabled={!valid || busy}>
              {busy ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Saving…</> : "Allow it"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

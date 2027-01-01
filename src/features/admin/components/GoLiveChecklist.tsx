import * as React from "react"
import { useNavigate } from "react-router"
import { Button } from "@/components/ui/button"
import { Banner, ToneShape } from "@/components/ui/status"
import { api, errMsg, type GoLiveReadiness } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { goLiveSummary } from "@/lib/goLive"

/**
 * The real state of "can we serve guests?": every automatic step is derived by the server from what actually exists (menu, tables, kitchen PIN,
 * a kitchen sign-in, a completed test order ...). Only physical steps the software cannot see can be ticked by hand, and those are recorded.
 */
export function GoLiveChecklist({ outletId, role }: { outletId: string; role?: string }) {
  const navigate = useNavigate()
  const [data, setData] = React.useState<GoLiveReadiness | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [showDone, setShowDone] = React.useState(false)

  // reload trigger: bump to re-read; the read itself lives inside the effect so state is only set after the response arrives
  const [reloadKey, setReloadKey] = React.useState(0)
  React.useEffect(() => {
    let alive = true
    api.restaurants.readiness(outletId).then(
      (d) => { if (alive) { setData(d); setError(null) } },
      (e) => { if (alive) setError(errMsg(e, "Could not load the go-live checklist.")) },
    )
    return () => { alive = false }
  }, [outletId, reloadKey])
  const load = () => setReloadKey((k) => k + 1)

  const canEdit = role === "SUPER_OWNER" || role === "STORE_MANAGER"
  const attest = async (key: string, done: boolean) => {
    setBusy(key)
    try {
      setData(await api.restaurants.confirmStep(outletId, key, done))
    } catch (e) {
      toast.error(errMsg(e, "Could not save that."))
    } finally {
      setBusy(null)
    }
  }

  if (error) return <Banner tone="care" role="alert" title={error} actions={<Button variant="ghost" onClick={load}>Try again</Button>} />
  if (!data) return null
  // Once everything required is genuinely done the checklist has done its job: don't keep occupying the dashboard
  if (data.ready) return null
  const steps = data.steps.filter((s) => showDone || s.status !== "DONE")

  return (
    <section aria-label="Go-live checklist" data-testid="go-live" className="rounded-3xl bg-surface-low p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[240px] flex-1">
          <h2 className="font-heading text-xl font-semibold leading-[26px]">Before you serve your first guest</h2>
          <p className="text-[15px] leading-[22px] text-ink-2">{goLiveSummary(data.steps)}</p>
        </div>
        <div className="-ml-3 flex flex-wrap sm:ml-0">
          <Button variant="ghost" className="px-3" onClick={load}>Check again</Button>
          {data.done > 0 && <Button variant="ghost" className="px-3" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>{showDone ? "Hide done steps" : "Show done steps"}</Button>}
        </div>
      </div>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-high" aria-hidden>
        <div className="h-full rounded-full bg-leaf transition-[width]" style={{ width: `${Math.round((data.done / Math.max(1, data.total)) * 100)}%` }} />
      </div>

      <ul className="mt-2 divide-y divide-line">
          {steps.map((s) => {
            const attestKey = s.confirmKey
            return (
              <li key={s.key} data-step={s.key} data-status={s.status} className="flex flex-wrap items-center gap-x-3.5 gap-y-2 py-3.5">
                <ToneShape tone={s.status === "DONE" ? "good" : s.status === "ATTENTION" ? "care" : "quiet"} className="h-8 w-8" />
                <div className="min-w-[200px] flex-1">
                  <p className="text-base font-semibold leading-[22px]">{s.label}{!s.required && <span className="font-normal text-ink-2"> (optional)</span>}</p>
                  <p className="text-[15px] leading-5 text-ink-2">{s.hint}</p>
                  {s.confirmedAt && <p className="text-sm leading-5 text-ink-2">You confirmed this on {new Date(s.confirmedAt).toLocaleDateString("en-IN")}</p>}
                </div>
                {s.status !== "DONE" && s.source === "AUTO" && <Button variant="ghost" onClick={() => navigate(s.link)} aria-label={`Open: ${s.label}`}>Open</Button>}
                {s.source === "MANUAL" && attestKey && canEdit && (s.confirmedAt || s.status !== "DONE") && (
                  <Button variant={s.confirmedAt ? "ghost" : "secondary"} disabled={busy === attestKey} onClick={() => void attest(attestKey, !s.confirmedAt)}>{busy === attestKey ? "Saving…" : s.confirmedAt ? "Undo" : "I have done this"}</Button>
                )}
              </li>
            )
          })}
      </ul>
    </section>
  )
}

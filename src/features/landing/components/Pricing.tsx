import * as React from "react"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/ui/status"
import { cn } from "@/lib/utils"
import { Band } from "./Sections"
import { FOUNDING_10, FOUNDING_10_PUBLISHED, GST_NOTE, PLANS, TRIAL_NOTE, annualPrice, annualSaving, inr, type LandingPlan } from "../plans"

export interface PilotIntent {
  kind: "trial" | "enterprise"
  /** the plan the visitor was looking at, passed on so the team knows what they asked about */
  plan?: string
}
type Open = (intent?: PilotIntent) => void

export function Pricing({ onOpenPilot }: { onOpenPilot: Open }) {
  const [yearly, setYearly] = React.useState(false)
  return (
    <Band id="pricing" tinted title="Simple prices" sub="Pay for the software, never a share of your sales.">
      <div role="group" aria-label="How you pay" className="mt-6 inline-flex rounded-full bg-surface-high p-1">
        {([[false, "Monthly"], [true, "Yearly, 2 months free"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={yearly === v} onClick={() => setYearly(v)} className={cn("min-h-11 rounded-full px-4 text-[15px] font-semibold", yearly === v ? "bg-mist text-on-mist" : "text-ink-2")}>{label}</button>
        ))}
      </div>

      <ul className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {PLANS.map((p) => <PlanCard key={p.key} plan={p} yearly={yearly} onOpenPilot={onOpenPilot} />)}
      </ul>

      <div className="mt-6 max-w-[70ch] space-y-1.5 text-[15px] leading-[22px] text-ink-2">
        <p>{TRIAL_NOTE}</p>
        <p>{GST_NOTE}</p>
      </div>
      {FOUNDING_10_PUBLISHED && <Founding10 onOpenPilot={onOpenPilot} />}
    </Band>
  )
}

function PlanCard({ plan, yearly, onOpenPilot }: { plan: LandingPlan; yearly: boolean; onOpenPilot: Open }) {
  const first = plan.key === "STARTER"
  const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
  return (
    <li className={cn("flex flex-col rounded-3xl bg-surface-low p-5", first && "shadow-[inset_0_0_0_3px_var(--leaf)]")}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold leading-[26px]">{plan.name.replace("Pangat ", "")}</h3>
        {first && <StatusBadge tone="good">Good first choice</StatusBadge>}
      </div>
      <p className="mt-3 font-heading text-[32px] font-bold leading-10 tabular-nums">{plan.enquiry && <span className="text-xl">From </span>}{inr(yearly ? annualPrice(plan.monthly) : plan.monthly)}</p>
      <p className="text-sm leading-5 text-ink-2">{yearly ? `a year + GST. You save ${inr(annualSaving(plan.monthly))}.` : "a month + GST"}</p>
      <p className="mt-3 font-semibold leading-[22px]">{plan.tablesPerOutlet} tables, {plan.staffPerOutlet} people{plan.outlets > 1 && ` in each of ${many(plan.outlets, "outlet")}`}</p>
      <p className="mt-1 text-[15px] leading-5 text-ink-2">{plan.audience}</p>
      <ul className="mb-5 mt-3 flex-1 space-y-2 text-[15px] leading-5">
        {[...plan.includes, plan.support].map((f) => <li key={f} className="flex gap-2"><Check aria-hidden className="h-5 w-5 shrink-0 text-leaf" />{f}</li>)}
      </ul>
      <Button variant={first ? "default" : "secondary"} className="w-full" aria-label={plan.enquiry ? undefined : `Start 14 days free with ${plan.name}`} onClick={() => onOpenPilot(plan.enquiry ? { kind: "enterprise", plan: plan.name } : { kind: "trial", plan: plan.name })}>
        {plan.enquiry ? "Talk to us" : "Start 14 days free"}
      </Button>
    </li>
  )
}

/** Shown only when FOUNDING_10_PUBLISHED is switched on by the founders (see plans.ts). */
function Founding10({ onOpenPilot }: { onOpenPilot: Open }) {
  return (
    <div id="founding-10" className="mt-10 max-w-[56rem] rounded-3xl bg-surface-low p-6">
      <h3 className="font-heading text-2xl font-semibold leading-[30px]">{FOUNDING_10.title}</h3>
      <p className="mt-1 text-ink-2">{FOUNDING_10.intro}</p>
      <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {FOUNDING_10.perks.map((p) => <li key={p} className="flex gap-2"><Check aria-hidden className="h-5 w-5 shrink-0 text-leaf" />{p}</li>)}
      </ul>
      <p className="mt-4 text-sm leading-5 text-ink-2">{FOUNDING_10.fineprint}</p>
      <Button className="mt-5" onClick={() => onOpenPilot({ kind: "trial", plan: "Founding 10" })}>Apply</Button>
    </div>
  )
}

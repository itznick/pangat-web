import { StatusBadge, type StatusTone } from "@/components/ui/status"
import { cn } from "@/lib/utils"
import { STATUS_META } from "../billing"
import type { SubscriptionInvoice, SubscriptionStatus } from "@/types/domain"

const AS: Record<"good" | "warn" | "bad" | "muted", StatusTone> = { good: "good", warn: "care", bad: "stop", muted: "quiet" }

export function StatusPill({ status }: { status: SubscriptionStatus }) {
  const m = STATUS_META[status]
  return <StatusBadge tone={status === "TRIAL" ? "hand" : AS[m.tone]}>{m.label}</StatusBadge>
}

const INVOICE: Record<SubscriptionInvoice["status"], [StatusTone, string]> = { PAID: ["good", "Paid"], DRAFT: ["quiet", "Not sent yet"], FAILED: ["stop", "Payment failed"], REFUNDED: ["quiet", "Money returned"] }

export function InvoicePill({ status }: { status: SubscriptionInvoice["status"] }) {
  const [tone, label] = INVOICE[status]
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}

/** Usage bar: green, then yellow from 80% and at the limit, red only when over it. A limit of 0 means "unknown". */
export function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const known = limit > 0
  const pct = known ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3 text-base">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{used}{known ? ` of ${limit}` : limit < 0 ? ", no limit" : ""}</span>
      </div>
      {known && (
        <div className="h-3 overflow-hidden rounded-full bg-surface-high" role="progressbar" aria-valuenow={used} aria-valuemax={limit} aria-label={label}>
          <div className={cn("h-full rounded-full", used > limit ? "bg-kokum" : pct >= 80 ? "bg-haldi" : "bg-leaf")} style={{ width: `${Math.max(pct, used > 0 ? 4 : 0)}%` }} />
        </div>
      )}
    </div>
  )
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-2">
      <p className="text-base text-ink-2">{label}</p>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-right text-base font-semibold">{children}</div>
    </div>
  )
}

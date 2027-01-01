import { inr } from "@/lib/money"
import { useState } from "react"
import { ChartNoAxesColumn, Loader2, RefreshCw } from "lucide-react"
import { useOnChange } from "@/hooks/useOnChange"
import { useQuery } from "@/hooks/useQuery"
import { api, errMsg } from "@/lib/api"
import { useAuthStore } from "@/stores/useAuthStore"
import type { SalesReport } from "@/types/domain"
import { UpgradeNotice, isPlanError } from "@/components/UpgradeNotice"
import { cn } from "@/lib/utils"
import { minutesLabel, useIstToday } from "@/lib/time"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { Button } from "@/components/ui/button"
import { BarList, ColumnChart } from "@/components/ui/charts"
import { FilterChips } from "@/components/ui/chips"
import { EmptyState } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Stat } from "@/components/ui/stat"
import { Banner } from "@/components/ui/status"

/** "2026-12-16" -> "16 Dec" (with the year when asked) */
const dayLabel = (iso: string, year = false) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" })
/** "2026-12-20" -> "Sunday" */
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" })
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`
const localDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) // outlet time (IST)

const PRESETS = [
  { id: "today", label: "Today", days: 0 },
  { id: "7d", label: "7 days", days: 6 },
  { id: "30d", label: "30 days", days: 29 },
  { id: "90d", label: "90 days", days: 89 },
] as const

const METHOD: Record<string, string> = { UPI_INSTANT: "UPI", ONLINE: "Online (Razorpay)", PAY_AT_COUNTER: "Pay at counter", COD: "Cash on delivery", UNKNOWN: "Not known" }
const TYPE: Record<string, string> = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" }

export function AdminReportsPage() {
  const slug = useAuthStore((s) => s.currentOutlet?.slug)
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["id"] | "custom">("7d")
  // Moves on at midnight India time, so a page left open overnight shows the new day (T-096)
  const today = useIstToday()
  const [from, setFrom] = useState(() => localDay(new Date(new Date().getTime() - 6 * 86_400_000)))
  const [to, setTo] = useState(today)
  const report = useQuery(() => api.reports.summary(slug as string, from, to), `${slug}|${from}|${to}`, { enabled: !!slug })
  const data: SalesReport | null = report.data ?? report.lastData ?? null
  const loading = report.loading
  const error = report.error ? { message: errMsg(report.error), plan: isPlanError(report.error) } : null
  const load = report.reload

  const choose = (id: (typeof PRESETS)[number]["id"], day = today) => {
    const p = PRESETS.find((x) => x.id === id)!
    setPreset(id)
    setTo(day)
    setFrom(new Date(Date.parse(`${day}T12:00:00Z`) - p.days * 86_400_000).toISOString().slice(0, 10))
  }
  // A preset range ("Today", "Last 7 days") follows the calendar; a custom range stays as chosen
  useOnChange(today, (day) => { if (preset !== "custom") choose(preset, day) })

  const t = data?.totals
  const daily = data?.daily ?? []
  const best = daily.reduce<(typeof daily)[number] | null>((a, d) => (d.sales > (a?.sales ?? 0) ? d : a), null)
  const range = data ? (data.range.from === data.range.to ? dayLabel(data.range.to, true) : `${dayLabel(data.range.from)} to ${dayLabel(data.range.to, true)}`) : ""
  // From the first busy hour to the last one: a restaurant that opens at 11 does not need 11 empty columns
  const hours = data?.hourly ?? []
  const firstHour = Math.min(...hours.map((h) => h.hour)), lastHour = Math.max(...hours.map((h) => h.hour))
  const byHour = hours.length ? Array.from({ length: lastHour - firstHour + 1 }, (_, i) => ({ hour: firstHour + i, orders: hours.find((h) => h.hour === firstHour + i)?.orders ?? 0 })) : []
  const peak = byHour.reduce<{ hour: number; orders: number } | null>((a, h) => (h.orders > (a?.orders ?? 0) ? h : a), null)
  const paidTotal = data?.byPaymentMethod.reduce((a, r) => a + r.sales, 0)
  const typeTotal = data?.byOrderType.reduce((a, r) => a + r.sales, 0)

  return (
    <PageShell>
      <PageHeader
        title="Reports"
        sub={range || "Sales, tax and what sells"}
        actions={<Button variant="ghost" size="icon" onClick={load} disabled={loading} aria-label="Refresh" title="Refresh" className="bg-transparent"><RefreshCw className={cn("h-5 w-5", loading && "animate-spin")} /></Button>}
      />
      <div className="flex-1 space-y-4 p-4 pb-16 sm:px-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <FilterChips label="Days" value={preset} onChange={(v) => (v === "custom" ? setPreset("custom") : choose(v))} chips={[...PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: "custom" as const, label: "Pick dates" }]} />
          {preset === "custom" && (
            <div className="flex flex-wrap items-center gap-3 text-[15px] font-semibold">
              <label className="flex items-center gap-2">From <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-11 w-auto dark:[color-scheme:dark]" /></label>
              <label className="flex items-center gap-2">To <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="h-11 w-auto dark:[color-scheme:dark]" /></label>
            </div>
          )}
        </div>

        {error?.plan ? (
          <UpgradeNotice message={error.message} />
        ) : error ? (
          <Banner tone="stop" title="Your report could not be loaded" actions={<Button variant="secondary" onClick={load}>Try again</Button>}>{error.message}</Banner>
        ) : !data || !t ? (
          <p role="status" className="flex items-center justify-center gap-2 py-20 text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Adding up your sales…</p>
        ) : t.orders === 0 ? (
          <section className="rounded-3xl bg-surface-low">
            <EmptyState icon={ChartNoAxesColumn} title={preset === "today" ? "No orders yet today" : "No orders in these days"} action={preset !== "30d" && <Button variant="secondary" onClick={() => choose("30d")}>Look at 30 days</Button>}>Numbers appear here after your first order.</EmptyState>
          </section>
        ) : (
          <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Stat title="Sales" value={inr(t.netSales)} sub={t.refunds ? `${inr(t.grossSales)} taken, ${inr(t.refunds)} given back` : "After refunds"} />
              <Stat title="Paid orders" value={t.paidOrders} sub={`${t.orders} in all`} />
              <Stat title="Average bill" value={inr(t.averageOrderValue)} sub="For each paid order" />
              <Stat title="Still to collect" value={inr(t.outstanding)} sub={`${t.pendingOrders} unpaid order${t.pendingOrders === 1 ? "" : "s"}`} tone={t.outstanding > 0 ? "turn" : undefined} />
            </div>

            <Card title={best ? (daily.length === 1 ? "Sales that day" : `${daily.length <= 14 ? weekday(best.day) : dayLabel(best.day)} was your best day`) : "No paid sales in these days"} sub={best ? `${inr(best.sales)}${daily.length === 1 ? "" : `. Sales by day, ${range}.`}` : undefined}>
              {best && daily.length > 1 && (
                <ColumnChart label="Sales by day" every={daily.length <= 8 ? 1 : Math.ceil(daily.length / 7)} columns={daily.map((d) => ({ label: daily.length <= 8 ? `${weekday(d.day).slice(0, 3)} ${Number(d.day.slice(8))}` : dayLabel(d.day), value: d.sales, text: inr(d.sales) }))} />
              )}
            </Card>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <Card title="Best sellers">
                {data.topItems.length === 0 ? <None>Nothing sold yet.</None> : <BarList rows={data.topItems.map((it) => ({ key: it.name, name: it.name, value: it.quantity, text: `${it.quantity} sold, ${inr(it.revenue)}` }))} />}
              </Card>
              <div className="space-y-4">
                <Card title="How guests paid">
                  {data.byPaymentMethod.length === 0 ? <None>No paid orders yet.</None> : <BarList max={paidTotal} rows={data.byPaymentMethod.map((r) => ({ key: r.method, name: METHOD[r.method] ?? r.method, value: r.sales, text: `${inr(r.sales)}, ${count(r.orders)}` }))} />}
                </Card>
                <Card title="Kinds of order">
                  {data.byOrderType.length === 0 ? <None>No orders yet.</None> : <BarList max={typeTotal} rows={data.byOrderType.map((r) => ({ key: r.type, name: TYPE[r.type] ?? r.type, value: r.sales, text: `${inr(r.sales)}, ${count(r.orders)}` }))} />}
                </Card>
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <Card title={peak ? `Busiest at ${hourLabel(peak.hour)}` : "Busiest hours"} sub="Orders by hour, India time.">
                {byHour.length === 0 ? <None>No orders yet.</None> : <ColumnChart label="Orders by hour" every={Math.ceil(byHour.length / 5)} height={150} columns={byHour.map((h) => ({ label: hourLabel(h.hour), value: h.orders, text: count(h.orders) }))} />}
              </Card>
              <Card title="Tax, charges and the kitchen">
                <dl className="divide-y divide-line">
                  <Line name="GST collected" note={(t.gstRefunded ?? 0) > 0 ? `After ${inr(t.gstRefunded ?? 0)} given back on refunds` : undefined}>{inr(t.gstCollected)}</Line>
                  <Line name="Service charge">{inr(t.serviceCharge)}</Line>
                  {(t.deliveryFees ?? 0) > 0 && <Line name="Delivery fees">{inr(t.deliveryFees ?? 0)}</Line>}
                  <Line name="Average cooking time" note={t.avgWaitMinutes ? `${minutesLabel(t.avgWaitMinutes)} wait before the kitchen starts` : undefined}>{t.avgKitchenMinutes ? minutesLabel(t.avgKitchenMinutes) : "Not known yet"}</Line>
                  <Line name="Cancelled orders" note={data.cancelled.refunded ? `${inr(data.cancelled.refunded)} given back` : undefined}>{data.cancelled.orders}</Line>
                </dl>
              </Card>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  )
}

const count = (n: number) => `${n} order${n === 1 ? "" : "s"}`

function Card({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl bg-surface-low p-5 sm:p-6">
      <h2 className="font-heading text-xl font-semibold leading-[26px]">{title}</h2>
      {sub && <p className="mt-0.5 text-[15px] leading-[22px] text-ink-2">{sub}</p>}
      {children && <div className="mt-4">{children}</div>}
    </section>
  )
}

const None = ({ children }: { children: React.ReactNode }) => <p className="text-base text-ink-2">{children}</p>

const Line = ({ name, note, children }: { name: string; note?: string; children: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
    <dt className="text-base leading-6">{name}{note && <span className="block text-sm leading-5 text-ink-2">{note}</span>}</dt>
    <dd className="text-base font-semibold leading-6 tabular-nums">{children}</dd>
  </div>
)

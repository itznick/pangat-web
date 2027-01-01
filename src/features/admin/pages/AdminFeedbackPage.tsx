import * as React from "react"
import { Check, Download, RefreshCw, Search, Star, X } from "lucide-react"
import { useQuery } from "@/hooks/useQuery"
import { timeAgo } from "@/lib/time"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { Button } from "@/components/ui/button"
import { BarList } from "@/components/ui/charts"
import { FilterChips } from "@/components/ui/chips"
import { EmptyState } from "@/components/ui/empty"
import { selectClass } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Stat } from "@/components/ui/stat"
import { StatusBadge, ToneShape } from "@/components/ui/status"
import { useAuthStore } from "@/stores/useAuthStore"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { CustomerFeedbackSummary, CustomerReviewItem } from "@/types/domain"

type Range = "7d" | "30d" | "all"
type Sort = "newest" | "lowest" | "highest"
const RANGE_MS: Record<Range, number> = { "7d": 7 * 864e5, "30d": 30 * 864e5, all: Infinity }
const HANDLED_KEY = "pangat_feedback_handled"

/** Tables may arrive as "04" or "T04"; show both consistently. */
// "05" -> "T05", "T05" stays, an outdoor "OD05" stays "OD05" (it used to become "TOD05")
const tcode = (t: string) => { const v = String(t ?? "").toUpperCase(); return /^(T|OD)/.test(v) ? v : `T${v}` }

const avg = (rs: CustomerReviewItem[]) => (rs.length ? rs.reduce((s, r) => s + r.rating, 0) / rs.length : 0)

export function AdminFeedbackPage() {
  const outlet = useAuthStore((s) => s.currentOutlet)
  const slug = outlet?.slug || ""
  // each result carries the moment it was fetched: that is "now" for the range filters (stable between renders, fresh on every load)
  const fb = useQuery(async () => ({ summary: await api.restaurants.getFeedback(slug), at: Date.now() }), slug, { enabled: !!slug })
  const shown = fb.data ?? fb.lastData
  const data: CustomerFeedbackSummary | null = shown?.summary ?? null
  const loading = fb.loading && !data
  const refreshing = fb.loading && !!data
  const error = fb.error ? (fb.error instanceof Error ? fb.error.message : "Could not load feedback") : null
  const [mountedAt] = React.useState(() => Date.now())
  const asOf = shown?.at ?? mountedAt
  const [range, setRange] = React.useState<Range>("30d")
  const [star, setStar] = React.useState<number | null>(null)
  const [tag, setTag] = React.useState<string | null>(null)
  const [q, setQ] = React.useState("")
  const [sort, setSort] = React.useState<Sort>("newest")
  const [attentionOnly, setAttentionOnly] = React.useState(false)
  const [handled, setHandled] = React.useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(HANDLED_KEY) || "[]"))
    } catch {
      return new Set()
    }
  })

  const toggleHandled = (id: string) => {
    const next = new Set(handled)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setHandled(next)
    try {
      localStorage.setItem(HANDLED_KEY, JSON.stringify([...next].slice(-500)))
    } catch {
      /* ignore */
    }
  }

  const all = data?.recentReviews ?? []
  const inRange = React.useMemo(() => all.filter((r) => asOf - new Date(r.createdAt).getTime() <= RANGE_MS[range]), [all, range, asOf])

  // Period summary is computed from the reviews in range so the filters and the numbers agree
  const total = inRange.length
  const mean = avg(inRange)
  const breakdown = [5, 4, 3, 2, 1].map((n) => ({ n, c: inRange.filter((r) => Math.round(r.rating) === n).length }))
  const positive = breakdown[0].c + breakdown[1].c
  const csat = total ? Math.round((positive / total) * 100) : 0
  const attention = inRange.filter((r) => r.rating <= 2 && !handled.has(r.id))

  // Trend vs the previous period of the same length (only for bounded ranges)
  const trend = React.useMemo(() => {
    if (range === "all") return null
    const span = RANGE_MS[range]
    const prev = all.filter((r) => {
      const age = asOf - new Date(r.createdAt).getTime()
      return age > span && age <= span * 2
    })
    return prev.length >= 3 && total >= 3 ? mean - avg(prev) : null
  }, [all, range, total, mean, asOf])

  const tags = React.useMemo(() => {
    const m = new Map<string, number>()
    inRange.forEach((r) => r.tags?.forEach((t) => m.set(t, (m.get(t) || 0) + 1)))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
  }, [inRange])

  const feed = React.useMemo(() => {
    const term = q.trim().toLowerCase()
    return inRange
      .filter((r) => (star === null || Math.round(r.rating) === star) && (!tag || r.tags?.includes(tag)) && (!attentionOnly || (r.rating <= 2 && !handled.has(r.id))))
      .filter((r) => !term || r.tableNumber?.toLowerCase().includes(term) || r.comment?.toLowerCase().includes(term) || r.tags?.some((t) => t.toLowerCase().includes(term)))
      .sort((a, b) =>
        sort === "lowest" ? a.rating - b.rating : sort === "highest" ? b.rating - a.rating : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
  }, [inRange, star, tag, q, sort, attentionOnly, handled])

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows = [["Date", "Table", "Rating", "Tags", "Comment"], ...feed.map((r) => [new Date(r.createdAt).toISOString(), r.tableNumber, String(r.rating), (r.tags || []).join("; "), r.comment || ""])]
    const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `feedback-${slug || "outlet"}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const filtersOn = star !== null || tag !== null || q !== "" || attentionOnly

  const clear = () => { setStar(null); setTag(null); setQ(""); setAttentionOnly(false) }

  return (
    <PageShell>
      <PageHeader
        title="Feedback"
        sub="What guests say right after they pay."
        actions={
          <>
            <Button variant="ghost" size="icon" onClick={fb.reload} aria-label="Refresh" title="Refresh" className="bg-transparent"><RefreshCw className={cn("h-5 w-5", refreshing && "animate-spin")} /></Button>
            <Button variant="secondary" onClick={exportCsv} disabled={feed.length === 0}><Download className="h-5 w-5" /> Download</Button>
          </>
        }
      />
      <div className="flex-1 space-y-4 p-4 pb-16 sm:px-6">
        {error && !data ? (
          <section className="rounded-3xl bg-surface-low"><EmptyState tone="stop" title="Feedback could not be loaded" action={<Button onClick={fb.reload}>Try again</Button>}>{error}</EmptyState></section>
        ) : loading && !data ? (
          <div role="status" aria-label="Loading feedback" className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-surface-mid" />)}</div>
        ) : all.length === 0 ? (
          <section className="rounded-3xl bg-surface-low"><EmptyState icon={Star} title="No feedback yet">Guests are asked to rate their visit right after they pay. What they say appears here.</EmptyState></section>
        ) : (
          <>
            <FilterChips label="Days" value={range} onChange={setRange} chips={[{ value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }, { value: "all", label: "All time" }]} />

            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <Stat title="Average" value={total ? mean.toFixed(1) : "–"} sub={trend !== null && Math.abs(trend) >= 0.05 ? `Out of 5, ${Math.abs(trend).toFixed(1)} ${trend > 0 ? "better" : "lower"} than before` : "Out of 5"} />
              <Stat title="Reviews" value={total} sub={`${data?.totalCount ?? 0} since you started`} />
              <Stat title="Happy guests" value={total ? `${csat}%` : "–"} sub="Gave 4 or 5 stars" />
              <Stat title="Not handled yet" value={attention.length} sub={attention.length ? "Gave 1 or 2 stars" : "No unhappy guest is waiting"} tone={attention.length ? "care" : undefined} onClick={() => setAttentionOnly((v) => !v)} pressed={attentionOnly} />
            </div>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <section className="min-w-0 rounded-3xl bg-surface-low lg:order-none">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:px-6 sm:pt-5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
                    <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search words or a table" aria-label="Search reviews" className="pl-12" />
                  </div>
                  <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Order of reviews" className={cn(selectClass, "sm:w-auto")}>
                    <option value="newest">Newest first</option>
                    <option value="lowest">Unhappy first</option>
                    <option value="highest">Happy first</option>
                  </select>
                </div>

                {filtersOn && (
                  <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-6">
                    {star !== null && <Chip onClear={() => setStar(null)}>{star} {star === 1 ? "star" : "stars"}</Chip>}
                    {tag && <Chip onClear={() => setTag(null)}>{tag}</Chip>}
                    {attentionOnly && <Chip onClear={() => setAttentionOnly(false)}>Not handled yet</Chip>}
                    {q && <Chip onClear={() => setQ("")}>“{q}”</Chip>}
                    <Button variant="ghost" onClick={clear}>Clear all</Button>
                  </div>
                )}

                {feed.length === 0 ? (
                  <EmptyState icon={Search} title="No reviews match" action={filtersOn && <Button variant="secondary" onClick={clear}>Show all</Button>}>{filtersOn ? "Try another word, or clear the filters." : "Nobody left a review in these days."}</EmptyState>
                ) : (
                  <ul className="divide-y divide-line border-t border-line">
                    {feed.map((r) => {
                      const low = r.rating <= 2
                      const done = handled.has(r.id)
                      return (
                        <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-5 sm:px-6">
                          <div className="min-w-0 flex-1 basis-60">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <Stars value={r.rating} />
                              <p className="text-sm text-ink-2">{tcode(r.tableNumber)}, {timeAgo(r.createdAt)}</p>
                            </div>
                            {r.comment && <p className="mt-2 max-w-[70ch] break-words text-[17px] leading-[26px]">{r.comment}</p>}
                            {r.tags?.length > 0 && <p className="mt-1.5 text-[15px] leading-[22px] text-ink-2">{r.tags.join(", ")}</p>}
                            {!r.comment && !r.tags?.length && <p className="mt-1.5 text-[15px] text-ink-2">Stars only, no words.</p>}
                          </div>
                          {low && (done
                            ? <button type="button" onClick={() => toggleHandled(r.id)} title="Mark as not handled"><StatusBadge tone="good">Handled</StatusBadge></button>
                            : <Button variant="secondary" onClick={() => toggleHandled(r.id)}><Check className="h-5 w-5" /> Mark as handled</Button>)}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              <aside className="grid grid-cols-1 gap-4 max-lg:row-start-1 sm:max-lg:grid-cols-2">
                <section className="rounded-3xl bg-surface-low p-5">
                  <h2 className="font-heading text-xl font-semibold leading-[26px]">Stars</h2>
                  <div className="mt-2"><BarList rows={breakdown.map(({ n, c }) => ({ key: String(n), name: n === 1 ? "1 star" : `${n} stars`, value: c, text: c, onClick: () => setStar(star === n ? null : n), on: star === n }))} max={total} /></div>
                </section>
                {tags.length > 0 && (
                  <section className="rounded-3xl bg-surface-low p-5">
                    <h2 className="font-heading text-xl font-semibold leading-[26px]">What guests mention</h2>
                    <div className="mt-2"><BarList rows={tags.slice(0, 6).map(([t, c]) => ({ key: t, name: t, value: c, text: c, onClick: () => setTag(tag === t ? null : t), on: tag === t }))} /></div>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
    </PageShell>
  )
}

/** The stars a guest gave; two or fewer also get the "look at this" shape, so an unhappy guest stands out without colour. */
function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-2" role="img" aria-label={`${value} out of 5 stars`}>
      {value <= 2 && <ToneShape tone="care" className="h-6 w-6" />}
      <span className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn("h-5 w-5", i <= Math.round(value) ? "fill-haldi text-haldi" : "text-edge")} />)}</span>
    </span>
  )
}

function Chip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-mist px-4 text-[15px] font-semibold text-on-mist">
      {children} <X className="h-4 w-4" aria-hidden /><span className="sr-only">, remove</span>
    </button>
  )
}

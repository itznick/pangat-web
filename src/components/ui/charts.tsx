import * as React from "react"
import { cn } from "@/lib/utils"

interface Column { label: string; value: number; /** The value in words, for the label and for screen readers */ text: string }

/** Columns along time, one colour. The tallest is labelled; point at or tab to any other to read it. */
export function ColumnChart({ columns, label, every = 1, height = 180 }: { columns: Column[]; label: string; /** Name every nth column under the chart */ every?: number; height?: number }) {
  const [at, setAt] = React.useState<number | null>(null)
  const max = Math.max(1, ...columns.map((c) => c.value))
  const peak = columns.findIndex((c) => c.value === max)
  const shown = at ?? (peak >= 0 ? peak : null)
  const n = columns.length
  return (
    <div>
      <div className={cn("relative flex items-end border-b border-line pt-8", n > 31 ? "gap-px" : "gap-0.5")} style={{ height }} onPointerLeave={() => setAt(null)}>
        {columns.map((c, i) => (
          <div key={c.label} className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center" onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} title={`${c.label}: ${c.text}`}>
            <div className={cn("w-[84%] max-w-16 rounded-t-[4px] transition-opacity", c.value ? "bg-[var(--chart-1)]" : "bg-surface-high", at !== null && at !== i && "opacity-45")} style={{ height: c.value ? `${Math.max(3, (c.value / max) * 100)}%` : 3 }} />
          </div>
        ))}
        {shown !== null && columns[shown]?.value > 0 && (
          <p aria-hidden className="pointer-events-none absolute top-0 whitespace-nowrap rounded-full bg-surface-mid px-2.5 text-sm font-semibold leading-6 text-ink" style={labelAt((shown + 0.5) / n)}>
            {at !== null || every > 1 ? `${columns[shown].label}: ` : ""}{columns[shown].text}
          </p>
        )}
      </div>
      <div aria-hidden className={cn("flex pt-1.5 text-sm leading-5 text-ink-2", n > 31 ? "gap-px" : "gap-0.5")}>
        {columns.map((c, i) => <span key={c.label} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{i % every === 0 ? c.label : ""}</span>)}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>{columns.map((c) => <tr key={c.label}><th scope="row">{c.label}</th><td>{c.text}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
/** Keeps the label over its column without letting it leave the chart at either end */
const labelAt = (x: number): React.CSSProperties => (x < 0.18 ? { left: 0 } : x > 0.82 ? { right: 0 } : { left: `${x * 100}%`, transform: "translateX(-50%)" })

interface Bar { key?: string; name: React.ReactNode; value: number; text: React.ReactNode; onClick?: () => void; on?: boolean }

/** Named bars, longest first as given. Each row can also be a filter. */
export function BarList({ rows, max }: { rows: Bar[]; /** What a full bar means; the largest value when left out */ max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-1">
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-4 text-base leading-6"><span className="min-w-0 text-ink">{r.name}</span><span className="shrink-0 text-ink-2">{r.text}</span></span>
            <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-surface-high"><span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.min(100, (r.value / (top || 1)) * 100)}%` }} /></span>
          </>
        )
        return (
          <li key={r.key ?? i}>
            {r.onClick
              ? <button type="button" aria-pressed={!!r.on} onClick={r.onClick} className={cn("-mx-2 block w-[calc(100%+1rem)] rounded-[14px] px-2 py-2 text-left transition-colors hover:bg-surface-mid", r.on && "bg-mist")}>{body}</button>
              : <div className="py-2">{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}

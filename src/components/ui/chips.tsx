import * as React from "react"
import { cn } from "@/lib/utils"
import { ScrollRow } from "./ScrollRow"

export interface Chip<T extends string> { value: T; label: string; count?: number | string; icon?: React.ElementType }

/** Pick one: a row of filters. The chosen one is filled; on a phone the row slides sideways. */
export function FilterChips<T extends string>({ label, chips, value, onChange, className }: { label: string; chips: Chip<T>[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <ScrollRow role="group" aria-label={label} className={cn("flex items-center gap-2 p-0.5", className)}>
      {chips.map((c) => {
        const on = c.value === value
        return (
          <button
            key={c.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c.value)}
            className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-[15px] font-semibold transition-[border-radius,background-color] duration-200", on ? "rounded-full bg-mist text-on-mist" : "edge rounded-[14px] text-ink hover:bg-surface-mid")}
          >
            {c.icon && <c.icon className="h-[18px] w-[18px]" />}
            {c.label}
            {c.count !== undefined && <span className="font-normal tabular-nums">{c.count}</span>}
          </button>
        )
      })}
    </ScrollRow>
  )
}

/** Switch between two or three views of the same page. */
export function ViewTabs<T extends string>({ label, tabs, value, onChange, className }: { label: string; tabs: Chip<T>[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cn("inline-flex max-w-full gap-1 overflow-x-auto rounded-full [scrollbar-width:none]", className)}>
      {tabs.map((t) => {
        const on = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-4 sm:px-5 text-[15px] font-semibold transition-[border-radius,background-color] duration-200", on ? "rounded-full bg-leaf text-on-leaf" : "rounded-[14px] bg-surface-high text-ink")}
          >
            {t.icon && <t.icon className="h-[18px] w-[18px]" />}
            {t.label}
            {t.count !== undefined && <span className="tabular-nums">{t.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

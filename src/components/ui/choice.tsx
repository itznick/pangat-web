/* eslint-disable react-refresh/only-export-components */
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

/** The row behind a choice. A chosen row turns green and rounder, so it is clear at a glance and without colour. */
export const choiceRow = (on: boolean) =>
  cn(
    "flex w-full min-h-14 cursor-pointer touch-manipulation items-center gap-3 px-4 py-2.5 text-left outline-none transition-[border-radius,background-color] duration-200 focus-visible:ring-[3px] focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface-low",
    on ? "rounded-[28px] bg-mist text-on-mist" : "rounded-[14px] bg-surface-high text-ink hover:brightness-95",
  )

/** The round (one of many) or square (any of many) mark at the start of a choice row. */
export function ChoiceMark({ on, many = false }: { on: boolean; many?: boolean }) {
  return (
    <span aria-hidden className={cn("grid h-5 w-5 shrink-0 place-items-center border-2", many ? "rounded-[6px]" : "rounded-full", on ? "border-leaf bg-leaf text-on-leaf" : "border-edge")}>
      {on && (many ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-on-leaf" />)}
    </span>
  )
}

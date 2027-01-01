import * as React from "react"
import { cn } from "@/lib/utils"
import { TONE_SOFT, type StatusTone } from "./status"

/** One number worth knowing. It is coloured only when it asks for something. */
export function Stat({ title, value, sub, tone, onClick, pressed, className }: { title: string; value: React.ReactNode; sub?: React.ReactNode; tone?: StatusTone; onClick?: () => void; pressed?: boolean; className?: string }) {
  const box = cn("min-w-0 rounded-3xl p-4 text-left sm:p-5", tone ? TONE_SOFT[tone] : "bg-surface-low text-ink", className)
  const body = (
    <>
      <span className="block text-[15px] font-semibold leading-5">{title}</span>
      <span className="mt-1 block break-words font-heading text-[28px] font-semibold leading-9 tabular-nums sm:text-[34px] sm:leading-[42px]">{value}</span>
      {sub && <span className={cn("block text-sm leading-5", !tone && "text-ink-2")}>{sub}</span>}
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={pressed} className={cn(box, "transition-[border-radius] hover:brightness-[.98]", pressed && "!rounded-[40px] ring-2 ring-leaf")}>{body}</button>
    : <div className={box}>{body}</div>
}

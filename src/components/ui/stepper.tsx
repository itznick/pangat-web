import { Minus, Plus } from "lucide-react"
import { cn } from "@/lib/utils"

interface StepperProps {
  value: number
  onLess: () => void
  onMore: () => void
  lessLabel: string
  moreLabel: string
  lessDisabled?: boolean
  moreDisabled?: boolean
  className?: string
}

/** One less, how many, one more. Every button is at least 44px. */
export function Stepper({ value, onLess, onMore, lessLabel, moreLabel, lessDisabled, moreDisabled, className }: StepperProps) {
  const button = "grid h-full min-h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-full hover:bg-leaf/10 disabled:opacity-40"
  return (
    <div role="group" aria-label="Quantity" className={cn("inline-flex h-11 shrink-0 items-center rounded-full bg-mist text-on-mist", className)}>
      <button type="button" aria-label={lessLabel} onClick={onLess} disabled={lessDisabled} className={button}><Minus className="h-[18px] w-[18px]" /></button>
      <span aria-live="polite" className="min-w-7 text-center text-base font-semibold tabular-nums">{value}</span>
      <button type="button" aria-label={moreLabel} onClick={onMore} disabled={moreDisabled} className={button}><Plus className="h-[18px] w-[18px]" /></button>
    </div>
  )
}

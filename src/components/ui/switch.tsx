import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

interface SwitchProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
  id?: string
  /** Accessible name when there is no visible <label> */
  "aria-label"?: string
  "aria-describedby"?: string
}

const Switch = ({ checked, onCheckedChange, disabled, className, id, "aria-label": ariaLabel, "aria-describedby": describedBy }: SwitchProps) => {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-8 w-[52px] shrink-0 touch-manipulation items-center !rounded-[16px] transition-colors duration-150 before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-[''] outline-none focus-visible:ring-[3px] focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-leaf" : "bg-surface-high ",
        className
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-full transition-all duration-[280ms] ease-[var(--spring)]",
          checked ? "h-6 w-6 translate-x-6 bg-on-leaf text-leaf" : "h-4 w-4 translate-x-2 bg-edge text-transparent"
        )}
      >
        <Check className="h-4 w-4" strokeWidth={3} />
      </span>
    </button>
  )
}

export { Switch }

import { cn } from "@/lib/utils"
import { ToneShape, type StatusTone } from "./status"

/** A whole area with nothing to show: what happened, then what to do next. */
export function EmptyState({ tone = "quiet", icon, title, children, action, className, ...props }: Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & { tone?: StatusTone; icon?: React.ElementType; title: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col items-center px-4 py-12 text-center", className)} {...props}>
      <ToneShape tone={tone} icon={icon} className="h-[72px] w-[72px]" />
      <p className="mt-5 max-w-sm font-heading text-[22px] font-semibold leading-7 text-ink [text-wrap:balance]">{title}</p>
      {children && <div className="mt-2 max-w-sm text-base leading-6 text-ink-2">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

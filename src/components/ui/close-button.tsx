import { X } from "lucide-react"
import { cn } from "@/lib/utils"

export function CloseButton({ className, label = "Close", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label?: string }) {
  return (
    <button type="button" aria-label={label} className={cn("-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-mid hover:text-ink", className)} {...props}>
      <X className="h-5 w-5" />
    </button>
  )
}

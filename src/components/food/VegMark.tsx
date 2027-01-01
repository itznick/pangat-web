import { cn } from "@/lib/utils"

/** The mark Indian menus use: a dot in a square for veg, a triangle in a square for non-veg (so it reads without colour too). */
export function VegMark({ veg, className }: { veg: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 18 18" role="img" aria-label={veg ? "Veg" : "Non-veg"} className={cn("h-4 w-4 shrink-0", veg ? "text-leaf" : "text-kokum", className)}>
      <rect x="1.1" y="1.1" width="15.8" height="15.8" rx="4" fill="none" stroke="currentColor" strokeWidth="2.2" />
      {veg ? <circle cx="9" cy="9" r="3.6" fill="currentColor" /> : <path d="M9 4.9 13.2 12.4H4.8Z" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />}
    </svg>
  )
}

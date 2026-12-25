import { useState, useEffect } from "react"
import { Wifi, WifiOff, Leaf, Drumstick } from "lucide-react"
import { cn } from "@/lib/utils"
import { PangatLogo } from "@/components/ui/PangatLogo"
import { useCartStore, type DietaryFilter } from "@/stores/useCartStore"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

interface DinerTopBarProps {
  cafeName: string
  tableId: string
  /** A pure-veg outlet shows no Non-Veg filter (T-049) */
  vegOnly?: boolean
  /** The outlet is not taking orders: the pill says Closed instead of Live (T-049) */
  closed?: boolean
  /** The menu could not be loaded: nothing here is live */
  unavailable?: boolean
}

export function DinerTopBar({ cafeName, tableId, vegOnly = false, closed = false, unavailable = false }: DinerTopBarProps) {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine))
  const { dietaryFilter, setDietaryFilter } = useCartStore()

  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  const handleDietaryToggle = (filter: DietaryFilter) => {
    setDietaryFilter(dietaryFilter === filter ? "ALL" : filter)
  }

  return (
    <div id="diner-topbar" className="sticky top-0 [@media(max-height:500px)]:static z-30 bg-zinc-950/80 backdrop-blur-xl border-b border-white/[0.07] px-4 py-3 space-y-2.5">
      {/* Row 1: Cafe name + Table ID + Live connectivity */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* the basis makes the pills wrap under the name, not over it, when the phone's text size is very large */}
        <div className="flex items-center gap-3 min-w-0 grow basis-36">
          <PangatLogo size="sm" className="shrink-0" />
          <div className="min-w-0">
            <h1 title={cafeName} className="truncate font-heading text-base font-semibold text-zinc-100 tracking-tight">{cafeName}</h1>
            <p className="text-xs text-zinc-400 font-medium">{!tableId ? "" : /^takeaway$/i.test(tableId) ? "Takeaway" : `Table ${tableId}`}</p>
          </div>
        </div>

        {/* Connectivity status pill */}
        <div className="flex shrink-0 items-center gap-1.5">
        <ThemeToggle className="!h-10 !w-10" />
        <div
          className={cn(
            "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors",
            online && !closed
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : online
                ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-400",
            unavailable && online && "hidden"
          )}
        >
          {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {!online ? "Offline" : closed ? "Closed" : "Live"}
        </div>
        </div>
      </div>

      {/* Row 2: Dietary Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500 font-medium">Filter:</span>
        <button
          type="button"
          aria-pressed={dietaryFilter === "VEG"}
          onClick={() => handleDietaryToggle("VEG")}
          className={cn(
            "flex min-h-9 items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold border transition-all duration-200",
            dietaryFilter === "VEG"
              ? "bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/40"
              : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-emerald-600/50 hover:text-emerald-400"
          )}
        >
          <Leaf className="h-3 w-3" />
          Veg
        </button>
        {!vegOnly && (
        <button
          type="button"
          aria-pressed={dietaryFilter === "NON_VEG"}
          onClick={() => handleDietaryToggle("NON_VEG")}
          className={cn(
            "flex min-h-9 items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold border transition-all duration-200",
            dietaryFilter === "NON_VEG"
              ? "bg-rose-600 border-rose-600 text-white shadow-sm shadow-rose-600/40"
              : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-rose-600/50 hover:text-rose-400"
          )}
        >
          <Drumstick className="h-3 w-3" />
          Non-Veg
        </button>
        )}
      </div>
    </div>
  )
}

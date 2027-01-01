import { useState, useEffect } from "react"
import { DoorOpen, Moon, WifiOff } from "lucide-react"
import { StatusBadge } from "@/components/ui/status"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

interface DinerTopBarProps {
  cafeName: string
  tableId: string
  /** How long food usually takes, in minutes */
  prepMinutes?: number | null
  /** The outlet is not taking orders (T-049) */
  closed?: boolean
  /** Why: paused for a while, or shut for the day */
  paused?: boolean
  /** The menu could not be loaded: say nothing about being open */
  unavailable?: boolean
}

export function DinerTopBar({ cafeName, tableId, prepMinutes, closed = false, paused = false, unavailable = false }: DinerTopBarProps) {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine))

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

  const where = !tableId ? "" : /^takeaway$/i.test(tableId) ? "Takeaway" : `Table ${tableId}`
  const line = [where, prepMinutes ? `About ${prepMinutes} min` : ""].filter(Boolean).join(". ")
  return (
    <header id="diner-topbar" className="sticky top-0 z-30 rounded-b-[28px] bg-surface-mid px-4 py-3 [@media(max-height:500px)]:static">
      {/* the basis makes the status wrap under the name, not over it, when the phone's text size is very large */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 grow basis-40">
          <h1 title={cafeName} className="truncate font-heading text-[22px] font-semibold leading-7 text-ink">{cafeName}</h1>
          {line && <p className="text-[15px] leading-5 text-ink-2">{line}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!online ? (
            <StatusBadge tone="stop" icon={WifiOff}>Offline</StatusBadge>
          ) : unavailable ? null : closed ? (
            <StatusBadge tone={paused ? "care" : "quiet"} icon={paused ? undefined : Moon}>{paused ? "Paused" : "Closed"}</StatusBadge>
          ) : (
            <StatusBadge tone="good" icon={DoorOpen}>Open</StatusBadge>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

import { Wifi, WifiOff, RefreshCw, Loader2 } from "lucide-react"
import { useConnectionStore, CONNECTION_LABEL, type ConnectionStatus } from "@/lib/connection"
import { TONE_SOFT } from "@/components/ui/status"
import { cn } from "@/lib/utils"

const STYLE: Record<ConnectionStatus, string> = { connected: TONE_SOFT.good, synchronising: TONE_SOFT.hand, reconnecting: TONE_SOFT.care, offline: TONE_SOFT.stop }

/** Always-visible truth about whether this screen is live. */
export function ConnectionBadge({ onRetry }: { onRetry?: () => void }) {
  const status = useConnectionStore((s) => s.status)
  const Icon = status === "offline" ? WifiOff : status === "synchronising" ? Loader2 : status === "reconnecting" ? RefreshCw : Wifi
  return (
    <button
      type="button"
      onClick={onRetry}
      disabled={!onRetry || status === "connected"}
      aria-live="polite"
      data-testid="connection-status"
      data-status={status}
      title={status === "connected" ? "Live" : "Tap to refresh the order list now"}
      className={cn("inline-flex min-h-11 items-center gap-2 min-w-11 justify-center rounded-full px-3 sm:px-4 text-[15px] font-semibold", STYLE[status])}
    >
      <Icon className={cn("h-[18px] w-[18px]", (status === "synchronising" || status === "reconnecting") && "animate-spin")} />
      <span className="max-sm:sr-only">{CONNECTION_LABEL[status]}</span>
    </button>
  )
}

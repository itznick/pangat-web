import { PangatLogo } from "@/components/ui/PangatLogo"
import { useState, useEffect } from "react"
import { useNavigate } from "react-router"
import { useKdsStore } from "@/stores/useKdsStore"
import { useAuthStore } from "@/stores/useAuthStore"
import {
  ArrowLeft,
  Clock,
  Volume2,
  VolumeX,
  MonitorSmartphone,
  LogOut,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "@/components/ui/ThemeToggle"
import { ConnectionBadge } from "./ConnectionBadge"

function useLiveClock() {
  const [time, setTime] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return time
}

interface KDSTopBarProps {
  restaurantSlug?: string
}

export function KDSTopBar({ restaurantSlug }: KDSTopBarProps) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const outletName = useAuthStore((s) => s.currentOutlet?.name)

  const soundEnabled = useKdsStore((s) => s.soundEnabled)
  const setSoundEnabled = useKdsStore((s) => s.setSoundEnabled)
  const audioReady = useKdsStore((s) => s.audioReady)
  const enableAudio = useKdsStore((s) => s.enableAudio)
  const alertNewOrders = useKdsStore((s) => s.alertNewOrders)
  // "On" only when a new order will really be heard: wanted here, allowed by the browser, and not switched off in the outlet's settings
  const soundOn = soundEnabled && audioReady && alertNewOrders
  const soundLabel = !alertNewOrders ? "New-order alert is off in Settings" : `Sound: ${soundOn ? "ON" : "OFF"}`
  const switchSound = (on: boolean) => {
    setSoundEnabled(on)
    if (on && !audioReady) void enableAudio()
  }
  const wakeLock = useKdsStore((s) => s.wakeLock)
  const wakeLockDetail = useKdsStore((s) => s.wakeLockDetail)
  const setWakeLock = useKdsStore((s) => s.setWakeLock)
  const resync = useKdsStore((s) => s.resync)
  const time = useLiveClock()

  const timeStr = time.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })

  const isChefOnly = user?.role === "CHEF" || user?.role === "STEWARD"

  const handleReturnToDashboard = () => {
    // Never escalate permissions locally. If kitchen staff, return to login/exit.
    if (isChefOnly) {
      logout()
      navigate("/login?tab=pin", { replace: true })
      return
    }
    navigate("/admin") // the admin home sends each role to its own first screen (a cashier has no dashboard)
  }

  return (
    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between px-3 sm:px-6 py-2 sm:py-2.5 bg-zinc-950/80 backdrop-blur-xl border-b border-white/[0.07] shrink-0 gap-2 lg:gap-4">
      {/* Left: Exit/Back button + Title */}
      <div className="flex items-center justify-between md:justify-start gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleReturnToDashboard}
            className="gap-1.5 bg-zinc-800 hover:bg-zinc-700 border-zinc-700/80 text-zinc-200 text-xs font-medium cursor-pointer transition-colors shadow-xs shrink-0 h-11"
            title={isChefOnly ? "Exit Kitchen Station" : "Return to Admin Dashboard"}
            aria-label={isChefOnly ? "Exit Kitchen Station" : "Return to Admin Dashboard"}
          >
            {isChefOnly ? <LogOut className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
            <span className="hidden min-[400px]:inline">{isChefOnly ? "Exit Station" : "Dashboard"}</span>
          </Button>

          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <PangatLogo size="sm" className="shrink-0 !w-7 !h-7 sm:!w-8 sm:!h-8" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">KDS Station</h1>
                {user?.role === "CHEF" && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0">
                    Chef
                  </span>
                )}
              </div>
              <p className="text-[10px] sm:text-xs text-zinc-500 truncate">{outletName || restaurantSlug || 'Kitchen'}</p>
            </div>
          </div>
        </div>

        {/* Live clock on mobile */}
        <div className="flex lg:hidden items-center gap-1.5 bg-zinc-950/80 px-2 py-1 rounded-lg border border-zinc-800 text-xs font-mono font-bold text-zinc-200">
          <Clock className="h-3 w-3 text-amber-400 shrink-0" />
          <span>{timeStr}</span>
        </div>
      </div>

      {/* Center: live clock on desktop */}
      <div className="hidden lg:flex items-center gap-2.5 bg-zinc-950/80 px-3.5 py-1.5 rounded-xl border border-zinc-800 shadow-inner">
        <Clock className="h-4 w-4 text-amber-400 shrink-0" />
        <div className="flex flex-col text-left">
          <span className="text-[9px] uppercase tracking-wider text-zinc-500 font-semibold font-sans leading-none">
            Live Wall Clock
          </span>
          <span className="text-base font-mono font-bold text-zinc-100 tracking-wider tabular-nums leading-tight">
            {timeStr}
          </span>
        </div>
      </div>

      {/* Right: controls */}
      <div className="flex flex-wrap items-center justify-between md:justify-end gap-x-2 gap-y-2 sm:gap-x-4 pt-1 md:pt-0 border-t border-zinc-800/50 md:border-t-0">
        <ThemeToggle className="!h-11 !w-11" />
        {/* Sound toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2" title={alertNewOrders ? undefined : soundLabel} data-testid="kitchen-sound" data-on={soundOn}>
          {soundOn ? (
            <Volume2 className="h-3.5 w-3.5 text-zinc-400" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-zinc-500" />
          )}
          <span className={cn("hidden lg:inline text-[11px] sm:text-xs font-medium", soundOn ? "text-zinc-300" : "text-zinc-500")}>
            {soundLabel}
          </span>
          <Switch checked={soundOn} onCheckedChange={switchSound} disabled={!alertNewOrders} aria-label={alertNewOrders ? `Kitchen sound ${soundOn ? "on" : "off"}` : soundLabel} />
        </div>

        <ConnectionBadge onRetry={() => void resync(restaurantSlug)} />

        {/* Screen Wake Lock: reflects what the browser actually granted */}
        <button
          type="button"
          className={cn(
            "flex items-center gap-1.5 px-2 sm:px-2.5 py-1 min-h-11 rounded-full text-[11px] sm:text-xs font-semibold border transition-colors",
            wakeLock === "active"
              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-400 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
              : wakeLock === "blocked" || wakeLock === "unsupported"
                ? "bg-amber-50 dark:bg-amber-500/10 border-amber-500 dark:border-amber-500/40 text-amber-800 dark:text-amber-300"
                : "bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-400 hover:border-zinc-500"
          )}
          onClick={() => void setWakeLock(wakeLock !== "active")}
          disabled={wakeLock === "unsupported"}
          title={wakeLockDetail || (wakeLock === "active" ? "The screen will stay on while this page is open" : "Keep the screen on")}
          aria-label={wakeLock === "active" ? "Screen stays on" : wakeLock === "unsupported" ? "Set the tablet to never sleep" : "Keep the screen on"}
          data-testid="wake-lock"
          data-state={wakeLock}
        >
          <MonitorSmartphone className="h-3 w-3" />
          <span className="hidden lg:inline">
            {wakeLock === "active" ? "Screen stays on" : wakeLock === "unsupported" ? "Set tablet to never sleep" : wakeLock === "blocked" ? "Screen may sleep: retry" : "Keep screen on"}
          </span>
        </button>
      </div>
    </div>
  )
}

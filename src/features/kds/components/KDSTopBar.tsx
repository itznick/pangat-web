import { useState, useEffect } from "react"
import { useNavigate } from "react-router"
import { useKdsStore } from "@/stores/useKdsStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { ArrowLeft, Ban, LogOut, MonitorSmartphone, Volume2, VolumeX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "@/components/ui/ThemeToggle"
import { ConnectionBadge } from "./ConnectionBadge"

function useLiveClock() {
  const [time, setTime] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 5000)
    return () => clearInterval(id)
  }, [])
  return time
}

interface KDSTopBarProps {
  restaurantSlug?: string
  onShowSoldOut?: () => void
}

export function KDSTopBar({ restaurantSlug, onShowSoldOut }: KDSTopBarProps) {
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
  const soundLabel = !alertNewOrders ? "New-order alert is off in Settings" : `Sound ${soundOn ? "on" : "off"}`
  const switchSound = (on: boolean) => {
    setSoundEnabled(on)
    if (on && !audioReady) void enableAudio()
  }
  const wakeLock = useKdsStore((s) => s.wakeLock)
  const wakeLockDetail = useKdsStore((s) => s.wakeLockDetail)
  const setWakeLock = useKdsStore((s) => s.setWakeLock)
  const resync = useKdsStore((s) => s.resync)
  const time = useLiveClock()

  const timeStr = time.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })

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

  const exitLabel = isChefOnly ? "Exit Kitchen Station" : "Return to Admin Dashboard"
  const noSleep = wakeLock === "active" ? "Screen stays on" : wakeLock === "unsupported" ? "Set tablet to never sleep" : wakeLock === "blocked" ? "Screen may sleep. Try again" : "Keep screen on"

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={handleReturnToDashboard} title={exitLabel} aria-label={exitLabel} className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-leaf hover:bg-surface-mid">
          {isChefOnly ? <LogOut className="h-6 w-6" /> : <ArrowLeft className="h-6 w-6" />}
        </button>
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-semibold leading-7 tabular-nums"><span className="sr-only">Kitchen, </span>{timeStr}</h1>
          <p className="truncate text-sm leading-[18px] text-ink-2">{outletName || restaurantSlug || "Kitchen"}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <ConnectionBadge onRetry={() => void resync(restaurantSlug)} />
        <div className="flex min-h-11 items-center gap-2 px-1" title={alertNewOrders ? undefined : soundLabel} data-testid="kitchen-sound" data-on={soundOn}>
          {soundOn ? <Volume2 className="h-5 w-5 text-leaf" /> : <VolumeX className="h-5 w-5 text-ink-2" />}
          <span className="hidden text-[15px] font-semibold xl:inline">{soundLabel}</span>
          <Switch checked={soundOn} onCheckedChange={switchSound} disabled={!alertNewOrders} aria-label={alertNewOrders ? `Kitchen sound ${soundOn ? "on" : "off"}` : soundLabel} />
        </div>
        {/* Screen Wake Lock: reflects what the browser actually granted */}
        <button
          type="button"
          className={cn("inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-[15px] font-semibold", wakeLock === "active" ? "text-leaf" : wakeLock === "blocked" || wakeLock === "unsupported" ? "bg-haldi-soft text-on-haldi-soft" : "text-ink-2 hover:bg-surface-mid")}
          onClick={() => void setWakeLock(wakeLock !== "active")}
          disabled={wakeLock === "unsupported"}
          title={wakeLockDetail || (wakeLock === "active" ? "The screen will stay on while this page is open" : "Keep the screen on")}
          aria-label={wakeLock === "active" ? "Screen stays on" : wakeLock === "unsupported" ? "Set the tablet to never sleep" : "Keep the screen on"}
          data-testid="wake-lock"
          data-state={wakeLock}
        >
          <MonitorSmartphone className="h-5 w-5" />
          <span className="hidden xl:inline">{noSleep}</span>
        </button>
        <ThemeToggle />
        {onShowSoldOut && (
          <Button variant="secondary" onClick={onShowSoldOut} className="px-4">
            <Ban className="h-[18px] w-[18px]" />
            Sold out
          </Button>
        )}
      </div>
    </header>
  )
}

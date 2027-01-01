import { useState, useEffect, useMemo, useRef } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { playKitchenChime } from "@/lib/sound"
import { ScrollRow } from "@/components/ui/ScrollRow"
import { useParams } from "react-router"
import { BellRing, VolumeX, WifiOff } from "lucide-react"
import { Banner, ORDER_STATUS, ToneShape } from "@/components/ui/status"
import { cn } from "@/lib/utils"
import type { Order } from "@/types/domain"
import { KDSTopBar } from "./components/KDSTopBar"
import { KDSTicketCard } from "./components/KDSTicketCard"
import { OutOfStockDrawer } from "./components/OutOfStockDrawer"
import { useKdsStore } from "@/stores/useKdsStore"
import { Button } from "@/components/ui/button"
import { UpgradeNotice } from "@/components/UpgradeNotice"
import { useBilling } from "@/features/subscriptions/billing"
import { joinKdsRoom, onAccessRevoked, getSocket } from "@/lib/socket"
import { watchConnection, useConnectionStore } from "@/lib/connection"
import { armAudioUnlock, onAudioReadyChange, isAudioReady } from "@/lib/sound"

export function KDSPage() {
  const { restaurantSlug = "" } = useParams<{ restaurantSlug: string }>()
  const [showOutOfStock, setShowOutOfStock] = useState(false)
  const [showChimeToast, setShowChimeToast] = useState(false)
  const [mobileStage, setMobileStage] = useState<"NEW" | "PREP" | "READY">("NEW")

  const tickets = useKdsStore((s) => s.tickets)
  // an empty board is "All clear" only once the order list has really been read: until then it says it is loading, or that it failed
  const loading = useKdsStore((s) => s.isLoading)
  const unread = !useKdsStore((s) => s.boardRead) && tickets.length === 0
  const emptyLabel = !unread ? "All clear" : loading ? "Loading…" : "Not loaded"
  const emptyText = (none: string) => (!unread ? none : loading ? "Loading tickets…" : "Orders could not be loaded. Trying again…")
  const advanceTicket = useKdsStore((s) => s.advanceTicket)
  const sendBackTicket = useKdsStore((s) => s.sendBackTicket)
  const archiveTicket = useKdsStore((s) => s.archiveTicket)
  const chimeCount = useKdsStore((s) => s.chimeCount)
  // The API decides whether the kitchen display is available (plan, platform switch, override); it also refuses the live feed itself
  const billing = useBilling()
  const kdsLocked = billing.isLocked("KDS")
  const refreshBilling = billing.refresh

  // The server can withdraw the live kitchen feed while the screen is open: show the notice at once instead of a board that silently stops
  useEffect(() => onAccessRevoked((info) => { if (info.feature === "KDS") refreshBilling() }), [refreshBilling])
  // While locked, re-check now and then; when access is restored the board reloads and rejoins the live feed by itself
  useEffect(() => {
    if (!kdsLocked) return
    const t = setInterval(refreshBilling, 30000)
    return () => clearInterval(t)
  }, [kdsLocked, refreshBilling])
  const wasLocked = useRef(false)
  useEffect(() => {
    if (kdsLocked) { wasLocked.current = true; return }
    if (wasLocked.current && restaurantSlug) {
      wasLocked.current = false
      joinKdsRoom(restaurantSlug)
      useKdsStore.getState().fetchTickets(restaurantSlug)
    }
  }, [kdsLocked, restaurantSlug])

  // Fetch initial live tickets from API & connect socket
  useEffect(() => {
    if (restaurantSlug) {
      useKdsStore.getState().fetchTickets(restaurantSlug)
    }
  }, [restaurantSlug])

  // After ANY gap (socket reconnect, network back, tablet woke, slow safety poll) re-read the real list so no order is ever missing
  useEffect(() => {
    if (!restaurantSlug) return
    const stop = watchConnection(getSocket(), () => void useKdsStore.getState().resync(restaurantSlug))
    void useKdsStore.getState().setWakeLock(true) // keep the tablet awake; the top bar shows whether the browser actually allowed it
    return () => { stop(); void useKdsStore.getState().setWakeLock(false) }
  }, [restaurantSlug])

  // Sound: browsers keep audio locked until a tap. Show the truth and offer an explicit button; any tap also unlocks it.
  const soundEnabled = useKdsStore((s) => s.soundEnabled)
  const audioReady = useKdsStore((s) => s.audioReady)
  const alertNewOrders = useKdsStore((s) => s.alertNewOrders)
  const enableAudio = useKdsStore((s) => s.enableAudio)
  useEffect(() => {
    useKdsStore.setState({ audioReady: isAudioReady() })
    const off = onAudioReadyChange((ready) => useKdsStore.setState({ audioReady: ready }))
    const disarm = armAudioUnlock()
    return () => { off(); disarm() }
  }, [])

  // The server withdrew the kitchen feed (seen on a refetch): show the upgrade notice instead of a board that cannot update
  const accessDenied = useKdsStore((s) => s.accessDenied)
  useEffect(() => { if (accessDenied) refreshBilling() }, [accessDenied, refreshBilling])

  const connStatus = useConnectionStore((s) => s.status)
  const lastSyncedAt = useConnectionStore((s) => s.lastSyncedAt)

  // Chime when the store counts a sound alert (it already applied the sound and outlet preferences); the banner shows for every new
  // order the outlet wants flagged, sound or not, so a muted kitchen still sees it. Only a change of the counters counts: flipping
  // the Sound switch must not replay the last alert.
  const newOrderSeq = useKdsStore((s) => s.newOrderSeq)
  const lastChime = useRef(chimeCount)
  useEffect(() => {
    if (chimeCount === lastChime.current) return
    lastChime.current = chimeCount
    if (chimeCount !== 0) playKitchenChime()
  }, [chimeCount])
  useOnChange(newOrderSeq, (c) => { if (c !== 0) setShowChimeToast(true) })
  useEffect(() => {
    if (newOrderSeq === 0) return
    const timer = setTimeout(() => setShowChimeToast(false), 2500)
    return () => clearTimeout(timer)
  }, [newOrderSeq])

  // Oldest first in every column: the order that has waited longest is always at the top, never buried under newer ones
  const oldestFirst = useMemo(() => [...tickets].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()), [tickets])
  const newTickets = useMemo(() => oldestFirst.filter((t) => t.orderStatus === "RECEIVED"), [oldestFirst])
  const inPrepTickets = useMemo(() => oldestFirst.filter((t) => t.orderStatus === "PREPARING"), [oldestFirst])
  const readyTickets = useMemo(
    () => oldestFirst.filter((t) => t.orderStatus === "READY" || t.orderStatus === "DISPATCHED"),
    [oldestFirst]
  )

  const columns = useMemo(() => [
    { id: "NEW" as const, label: "New", status: "RECEIVED", count: newTickets.length, tickets: newTickets },
    { id: "PREP" as const, label: "Cooking", status: "PREPARING", count: inPrepTickets.length, tickets: inPrepTickets },
    { id: "READY" as const, label: "Ready", status: "READY", count: readyTickets.length, tickets: readyTickets },
  ], [newTickets, inPrepTickets, readyTickets])

  const activeMobileColumn = columns.find((c) => c.id === mobileStage) || columns[0]

  if (kdsLocked) {
    return (
      <div className="h-dvh flex flex-col overflow-hidden bg-surface">
        <KDSTopBar restaurantSlug={restaurantSlug} />
        <UpgradeNotice message="The kitchen display is not included in your current plan, or has been switched off for your account. Ask the restaurant owner to review the plan, or contact Pangat support." />
      </div>
    )
  }

  const card = (ticket: Order) => <KDSTicketCard key={ticket.id} ticket={ticket} onAdvance={advanceTicket} onArchive={archiveTicket} onSendBack={sendBackTicket} />

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-surface text-ink">
      <KDSTopBar restaurantSlug={restaurantSlug} onShowSoldOut={() => setShowOutOfStock(true)} />

      <div className="shrink-0 space-y-2 px-3 empty:hidden sm:px-4">
        {/* Not live: say so plainly, with how stale the list may be */}
        {(connStatus === "offline" || connStatus === "reconnecting") && (
          <Banner role="alert" data-testid="offline-banner" tone={connStatus === "offline" ? "stop" : "care"} icon={WifiOff} title={`${connStatus === "offline" ? "No internet." : "Lost the live connection."} New orders may not appear`}>
            Do not rely on this screen{lastSyncedAt ? `. Last updated ${new Date(lastSyncedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : ""}. It refreshes by itself when the connection returns.
          </Banner>
        )}

        {/* Sound is locked until someone taps: never pretend it is on */}
        {soundEnabled && alertNewOrders && !audioReady && (
          <Banner role="alert" data-testid="enable-sound-banner" tone="care" icon={VolumeX} title="Kitchen sound is off">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>New orders will be silent until you turn it on.</span>
              <Button onClick={() => void enableAudio()} data-testid="enable-sound">Turn on sound</Button>
            </div>
          </Banner>
        )}
      </div>

      {/* A new order has just come in */}
      {showChimeToast && (
        <div role="status" className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-night py-3 pl-3 pr-6 text-lg font-semibold text-on-night shadow-lg animate-in fade-in slide-in-from-bottom-2">
          <ToneShape tone="turn" icon={BellRing} className="h-9 w-9" />
          New order
        </div>
      )}

      {/* Phone and tablet: one stage at a time */}
      <ScrollRow role="tablist" aria-label="Order stage" className="flex shrink-0 items-center gap-1 px-3 pt-2 sm:px-4 lg:hidden">
        {columns.map((col) => (
          <button
            key={col.id}
            type="button"
            role="tab"
            aria-selected={mobileStage === col.id}
            onClick={() => setMobileStage(col.id)}
            className={cn("flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap px-2 text-[17px] font-semibold transition-[border-radius,background-color] duration-200", mobileStage === col.id ? "rounded-full bg-mist text-on-mist" : "rounded-[14px] bg-surface-mid text-ink-2")}
          >
            {col.label}
            <span className="tabular-nums">{unread ? "–" : col.count}</span>
          </button>
        ))}
      </ScrollRow>
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-3 sm:p-4 md:grid md:auto-rows-max md:grid-cols-2 md:content-start md:items-start md:gap-3 md:space-y-0 lg:hidden">
        {activeMobileColumn.tickets.length === 0 ? <NoTickets text={emptyText("Nothing here right now")} className="md:col-span-2" /> : activeMobileColumn.tickets.map(card)}
      </div>

      {/* Wide screen: the whole line, left to right */}
      <div className="hidden flex-1 grid-cols-3 gap-3 overflow-hidden p-4 lg:grid">
        {columns.map((col) => (
          <section key={col.id} aria-label={col.label} className="flex flex-col overflow-hidden rounded-3xl bg-surface-mid">
            <div className="flex shrink-0 items-center gap-3 px-4 py-3">
              <ToneShape tone={ORDER_STATUS[col.status].tone} icon={ORDER_STATUS[col.status].icon} className="h-9 w-9" />
              <h2 className="font-heading text-[22px] font-semibold leading-7">{col.label}</h2>
              <span className="ml-auto font-heading text-[22px] font-semibold tabular-nums">{unread ? emptyLabel : col.count}</span>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
              {col.tickets.length === 0 ? <NoTickets text={emptyText("Nothing here right now")} /> : col.tickets.map(card)}
            </div>
          </section>
        ))}
      </div>

      <OutOfStockDrawer open={showOutOfStock} onClose={() => setShowOutOfStock(false)} />
    </div>
  )
}

function NoTickets({ text, className }: { text: string; className?: string }) {
  return <p className={cn("px-4 py-12 text-center text-[17px] text-ink-2", className)}>{text}</p>
}

export { KDSPage as default }

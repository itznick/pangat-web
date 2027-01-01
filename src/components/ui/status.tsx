/* eslint-disable react-refresh/only-export-components */
import * as React from "react"
import { Armchair, BellRing, Bike, Check, CheckCheck, CookingPot, Hand, Hourglass, Loader, Minus, TriangleAlert, Undo2, Utensils, Wallet, X, Ban } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Every status in Pangat answers one question: whose turn is it?
 * turn = someone must act now · hand = being handled · good = done · care = look at this soon · stop = failed or ended · quiet = nothing to do.
 * Each tone has its own shape and icon as well as its colour, so it still reads without colour.
 */
export type StatusTone = "turn" | "hand" | "good" | "care" | "stop" | "quiet"

const PATH: Record<StatusTone, string> = {
  quiet: "M24 1a23 23 0 1 1 0 46a23 23 0 1 1 0-46Z",
  turn: "M24.0 0.5L25.5 1.0L26.9 2.2L28.1 3.5L29.3 4.3L30.7 4.2L32.4 3.7L34.2 3.3L35.8 3.6L36.8 4.8L37.4 6.6L37.8 8.3L38.4 9.6L39.7 10.2L41.4 10.6L43.2 11.2L44.4 12.3L44.7 13.8L44.3 15.6L43.8 17.3L43.7 18.7L44.5 19.9L45.8 21.1L47.0 22.5L47.5 24.0L47.0 25.5L45.8 26.9L44.5 28.1L43.7 29.3L43.8 30.7L44.3 32.4L44.7 34.2L44.4 35.8L43.2 36.8L41.4 37.4L39.7 37.8L38.4 38.4L37.8 39.7L37.4 41.4L36.8 43.2L35.8 44.4L34.2 44.7L32.4 44.3L30.7 43.8L29.3 43.7L28.1 44.5L26.9 45.8L25.5 47.0L24.0 47.5L22.5 47.0L21.1 45.8L19.9 44.5L18.7 43.7L17.3 43.8L15.6 44.3L13.8 44.7L12.2 44.4L11.2 43.2L10.6 41.4L10.2 39.7L9.6 38.4L8.3 37.8L6.6 37.4L4.8 36.8L3.6 35.8L3.3 34.2L3.7 32.4L4.2 30.7L4.3 29.3L3.5 28.1L2.2 26.9L1.0 25.5L0.5 24.0L1.0 22.5L2.2 21.1L3.5 19.9L4.3 18.7L4.2 17.3L3.7 15.6L3.3 13.8L3.6 12.2L4.8 11.2L6.6 10.6L8.3 10.2L9.6 9.6L10.2 8.3L10.6 6.6L11.2 4.8L12.2 3.6L13.8 3.3L15.6 3.7L17.3 4.2L18.7 4.3L19.9 3.5L21.1 2.2L22.5 1.0L24.0 0.5Z",
  hand: "M24.0 0.5L25.5 0.7L27.0 1.3L28.3 2.2L29.6 3.1L30.8 3.9L32.1 4.6L33.4 5.0L34.8 5.2L36.4 5.5L37.9 5.8L39.4 6.5L40.6 7.4L41.5 8.6L42.2 10.1L42.5 11.6L42.8 13.2L43.0 14.6L43.4 15.9L44.1 17.2L44.9 18.4L45.8 19.7L46.7 21.0L47.3 22.5L47.5 24.0L47.3 25.5L46.7 27.0L45.8 28.3L44.9 29.6L44.1 30.8L43.4 32.1L43.0 33.4L42.8 34.8L42.5 36.4L42.2 37.9L41.5 39.4L40.6 40.6L39.4 41.5L37.9 42.2L36.4 42.5L34.8 42.8L33.4 43.0L32.1 43.4L30.8 44.1L29.6 44.9L28.3 45.8L27.0 46.7L25.5 47.3L24.0 47.5L22.5 47.3L21.0 46.7L19.7 45.8L18.4 44.9L17.2 44.1L15.9 43.4L14.6 43.0L13.2 42.8L11.6 42.5L10.1 42.2L8.6 41.5L7.4 40.6L6.5 39.4L5.8 37.9L5.5 36.4L5.2 34.8L5.0 33.4L4.6 32.1L3.9 30.8L3.1 29.6L2.2 28.3L1.3 27.0L0.7 25.5L0.5 24.0L0.7 22.5L1.3 21.0L2.2 19.7L3.1 18.4L3.9 17.2L4.6 15.9L5.0 14.6L5.2 13.2L5.5 11.6L5.8 10.1L6.5 8.6L7.4 7.4L8.6 6.5L10.1 5.8L11.6 5.5L13.2 5.2L14.6 5.0L15.9 4.6L17.2 3.9L18.4 3.1L19.7 2.2L21.0 1.3L22.5 0.7L24.0 0.5Z",
  good: "M40.6 7.4L41.6 8.6L42.4 9.9L42.9 11.4L43.2 12.9L43.3 14.5L43.2 16.0L43.0 17.5L42.8 19.0L42.5 20.3L42.3 21.6L42.1 22.8L42.1 24.0L42.1 25.2L42.3 26.4L42.5 27.7L42.8 29.0L43.0 30.5L43.2 32.0L43.3 33.5L43.2 35.1L42.9 36.6L42.4 38.1L41.6 39.4L40.6 40.6L39.4 41.6L38.1 42.4L36.6 42.9L35.1 43.2L33.5 43.3L32.0 43.2L30.5 43.0L29.0 42.8L27.7 42.5L26.4 42.3L25.2 42.1L24.0 42.1L22.8 42.1L21.6 42.3L20.3 42.5L19.0 42.8L17.5 43.0L16.0 43.2L14.5 43.3L12.9 43.2L11.4 42.9L9.9 42.4L8.6 41.6L7.4 40.6L6.4 39.4L5.6 38.1L5.1 36.6L4.8 35.1L4.7 33.5L4.8 32.0L5.0 30.5L5.2 29.0L5.5 27.7L5.7 26.4L5.9 25.2L5.9 24.0L5.9 22.8L5.7 21.6L5.5 20.3L5.2 19.0L5.0 17.5L4.8 16.0L4.7 14.5L4.8 12.9L5.1 11.4L5.6 9.9L6.4 8.6L7.4 7.4L8.6 6.4L9.9 5.6L11.4 5.1L12.9 4.8L14.5 4.7L16.0 4.8L17.5 5.0L19.0 5.2L20.3 5.5L21.6 5.7L22.8 5.9L24.0 5.9L25.2 5.9L26.4 5.7L27.7 5.5L29.0 5.2L30.5 5.0L32.0 4.8L33.5 4.7L35.1 4.8L36.6 5.1L38.1 5.6L39.4 6.4L40.6 7.4Z",
  care: "M19.3 5.6Q24-1.2 28.7 5.6L46 35.6Q49.5 44.5 41 44.5H7Q-1.5 44.5 2 35.6Z",
  stop: "M15.5 1.5H32.5Q35 1.5 36.8 3.3L44.7 11.2Q46.5 13 46.5 15.5V32.5Q46.5 35 44.7 36.8L36.8 44.7Q35 46.5 32.5 46.5H15.5Q13 46.5 11.2 44.7L3.3 36.8Q1.5 35 1.5 32.5V15.5Q1.5 13 3.3 11.2L11.2 3.3Q13 1.5 15.5 1.5Z",
}
const ICON: Record<StatusTone, React.ElementType> = { turn: Hand, hand: Loader, good: Check, care: TriangleAlert, stop: X, quiet: Minus }
const SOLID: Record<StatusTone, string> = {
  turn: "fill-haldi text-on-haldi", hand: "fill-neel text-on-neel", good: "fill-leaf text-on-leaf",
  care: "fill-haldi text-on-haldi", stop: "fill-kokum text-on-kokum", quiet: "fill-ash text-on-ash",
}
export const TONE_SOFT: Record<StatusTone, string> = {
  turn: "bg-haldi-soft text-on-haldi-soft", hand: "bg-neel-soft text-on-neel-soft", good: "bg-mist text-on-mist",
  care: "bg-haldi-soft text-on-haldi-soft", stop: "bg-kokum-soft text-on-kokum-soft", quiet: "bg-ash-soft text-on-ash-soft",
}

/** The tone's shape with its icon inside. Decorative: the words beside it carry the meaning. */
export function ToneShape({ tone, icon, className }: { tone: StatusTone; icon?: React.ElementType; className?: string }) {
  const Icon = icon ?? ICON[tone]
  return (
    <span aria-hidden className={cn("relative inline-grid h-5 w-5 shrink-0 place-items-center", SOLID[tone], className)}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full fill-[inherit]"><path d={PATH[tone]} /></svg>
      <Icon className={cn("relative h-[56%] w-[56%] fill-none", tone === "care" && !icon && "translate-y-[8%]")} strokeWidth={2.5} />
    </span>
  )
}

export function StatusBadge({ tone, icon, children, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone: StatusTone; icon?: React.ElementType }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full py-1 pl-1 pr-3 text-sm font-semibold leading-5", TONE_SOFT[tone], className)} {...props}>
      <ToneShape tone={tone} icon={icon} />
      {children}
    </span>
  )
}

/** A message that stays on the page: what happened, then what to do. */
export function Banner({ tone, icon, title, children, actions, className, ...props }: Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & { tone: StatusTone; icon?: React.ElementType; title?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div role={tone === "stop" ? "alert" : "status"} className={cn("flex items-start gap-3.5 rounded-[20px] px-4 py-3.5 text-[15px] leading-[22px]", TONE_SOFT[tone], className)} {...props}>
      <ToneShape tone={tone} icon={icon} className="h-9 w-9" />
      <div className="min-w-0 flex-1 self-center">
        {title && <p className="font-semibold">{title}</p>}
        {children}
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

interface StatusInfo { tone: StatusTone; label: string; icon: React.ElementType }
export const ORDER_STATUS: Record<string, StatusInfo> = {
  RECEIVED: { tone: "turn", label: "New", icon: BellRing },
  PREPARING: { tone: "hand", label: "Cooking", icon: CookingPot },
  READY: { tone: "good", label: "Ready", icon: Check },
  DISPATCHED: { tone: "hand", label: "On its way", icon: Bike },
  SERVED: { tone: "good", label: "Served", icon: Utensils },
  COMPLETED: { tone: "quiet", label: "Done", icon: CheckCheck },
  CANCELLED: { tone: "stop", label: "Cancelled", icon: X },
}
export const PAYMENT_STATUS: Record<string, StatusInfo> = {
  PENDING: { tone: "turn", label: "Payment pending", icon: Hourglass },
  PAID: { tone: "good", label: "Paid", icon: Check },
  FAILED: { tone: "stop", label: "Payment failed", icon: X },
  REFUND_PENDING: { tone: "hand", label: "Refund on its way", icon: Undo2 },
  NEEDS_REFUND: { tone: "care", label: "Must be refunded", icon: Undo2 },
  PARTIALLY_REFUNDED: { tone: "quiet", label: "Part refunded", icon: Undo2 },
  REFUNDED: { tone: "quiet", label: "Refunded", icon: Undo2 },
  CANCELLED: { tone: "quiet", label: "Not charged", icon: Ban },
}
export const TABLE_STATUS: Record<string, StatusInfo> = {
  VACANT: { tone: "quiet", label: "Vacant", icon: Armchair },
  PREPPING: { tone: "hand", label: "In kitchen", icon: CookingPot },
  OCCUPIED: { tone: "turn", label: "Bill to pay", icon: Wallet },
  SERVED: { tone: "good", label: "Served and paid", icon: Check },
}
/** A status from one of the lists above; an unknown value is shown in plain words, never as raw code. */
export function KnownStatus({ of, status, label, className }: { of: Record<string, StatusInfo>; status?: string | null; label?: string; className?: string }) {
  const s = of[status ?? ""] ?? { tone: "quiet" as const, label: (status ?? "Not known").toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), icon: Minus }
  return <StatusBadge tone={s.tone} icon={s.icon} className={className}>{label ?? s.label}</StatusBadge>
}

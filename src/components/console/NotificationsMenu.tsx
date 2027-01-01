import * as React from "react"
import { Tooltip } from "@/components/ui/tooltip"
import { Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty"
import { ToneShape, type StatusTone } from "@/components/ui/status"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { useOutsidePress } from "@/hooks/useModal"
import { cn } from "@/lib/utils"

export interface Notice {
  /** Stable id: an item stays "read" only while its id (and so its situation) is unchanged */
  id: string
  tone: "info" | "good" | "warn" | "bad"
  title: string
  body?: string
  icon: React.ElementType
  actionLabel?: string
  action?: () => void
}

const TONE: Record<Notice["tone"], StatusTone> = { info: "hand", good: "good", warn: "care", bad: "stop" }

const READ_KEY = "pangat_notice_read"

function loadRead(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) || "[]"))
  } catch {
    return new Set()
  }
}

/** Bell with an unread count and a popover list. Items are computed live by the caller. */
export function NotificationsMenu({ items, loading, failed }: { items: Notice[]; loading?: boolean; failed?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [read, setRead] = React.useState<Set<string>>(loadRead)
  const ref = React.useRef<HTMLDivElement>(null)
  useEscapeKey(open, () => setOpen(false))

  useOutsidePress(open, ref, () => setOpen(false))

  const persist = (next: Set<string>) => {
    setRead(next)
    try {
      localStorage.setItem(READ_KEY, JSON.stringify([...next].slice(-200)))
    } catch {
      /* ignore */
    }
  }
  const unread = items.filter((i) => !read.has(i.id)).length

  return (
    <div ref={ref} className="relative">
      <Tooltip label="Notices" disabled={open}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="dialog"
          aria-label={unread ? `Notices, ${unread} unread` : "Notices"}
          aria-expanded={open}
          className={cn("relative grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-surface-high", open && "bg-surface-high")}
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-leaf px-1 text-[13px] font-semibold leading-none text-on-leaf">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </Tooltip>

      {open && (
        <div
          role="dialog"
          aria-label="Notices"
          className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-[28px] bg-surface-low text-ink shadow-[var(--float)] animate-in fade-in zoom-in-95 duration-150 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]"
        >
          <div className="flex min-h-14 items-center justify-between gap-2 px-5 pt-2">
            <p className="font-heading text-xl font-semibold">Notices</p>
            {unread > 0 && <Button variant="ghost" className="-mr-3" onClick={() => persist(new Set([...read, ...items.map((i) => i.id)]))}>Mark all as read</Button>}
          </div>

          <div className="max-h-[min(60dvh,460px)] overflow-y-auto p-2">
            {items.length === 0 ? (
              loading ? <p className="px-5 py-10 text-center text-base text-ink-2">Checking…</p>
              : failed ? <EmptyState tone="care" title="Notices could not be loaded" className="py-8">Check your internet. We keep trying.</EmptyState>
              : <EmptyState tone="good" title="All caught up" className="py-8">We will tell you here when something needs you.</EmptyState>
            ) : (
              items.map((n) => {
                const isUnread = !read.has(n.id)
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      persist(new Set([...read, n.id]))
                      setOpen(false)
                      n.action?.()
                    }}
                    className="flex w-full items-start gap-3.5 rounded-[20px] p-3 text-left hover:bg-surface-mid"
                  >
                    <ToneShape tone={TONE[n.tone]} icon={n.icon} className="h-10 w-10" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base leading-6", isUnread && "font-semibold")}>{n.title}</span>
                      {n.body && <span className="block text-sm leading-5 text-ink-2">{n.body}</span>}
                      {n.actionLabel && <span className="mt-1 block text-sm font-semibold text-leaf">{n.actionLabel}</span>}
                    </span>
                    {isUnread && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf"><span className="sr-only">Not read yet</span></span>}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

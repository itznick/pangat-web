import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { createPortal } from "react-dom"
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { cn } from "@/lib/utils"
import type { Restaurant } from "@/types/domain"

interface OutletSwitcherProps {
  outlets: Restaurant[]
  current: Restaurant | null
  fallbackName: string
  onSelect: (outlet: Restaurant) => void
  /** Only owners can add outlets */
  onAdd?: () => void
}

/**
 * Outlet picker in the sidebar header. The list opens in a portal so the sidebar can never clip it,
 * supports search (for many branches) and arrow-key selection, and ends with "Add outlet".
 */
export function OutletSwitcher({ outlets, current, fallbackName, onSelect, onAdd }: OutletSwitcherProps) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [active, setActive] = React.useState(0)
  const [pos, setPos] = React.useState<{ left: number; top: number; width: number } | null>(null)
  const btnRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  const close = React.useCallback(() => {
    setOpen(false)
    setQuery("")
    btnRef.current?.focus()
  }, [])
  useEscapeKey(open, close)
  // "outside" = neither the trigger nor the portaled panel
  React.useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (btnRef.current?.contains(t) || panelRef.current?.contains(t)) return
      setOpen(false)
      setQuery("")
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [open])

  const place = React.useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.min(Math.max(r.width, 288), window.innerWidth - 16)
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 8, width })
  }, [])

  React.useLayoutEffect(() => {
    if (!open) return
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [open, place])

  const shown = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? outlets.filter((o) => `${o.name} ${o.branchArea ?? ""} ${o.slug}`.toLowerCase().includes(q)) : outlets
  }, [outlets, query])

  // when the list opens or its contents change, highlight the current outlet (or the first)
  useOnChange(`${open}|${query}|${outlets.length}|${current?.slug}`, () => {
    if (!open) return
    const i = shown.findIndex((o) => o.slug === current?.slug)
    setActive(i >= 0 ? i : 0)
  })

  const choose = (o: Restaurant) => {
    setOpen(false)
    setQuery("")
    if (o.slug !== current?.slug) onSelect(o)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, shown.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === "Enter" && shown[active]) {
      e.preventDefault()
      choose(shown[active])
    }
  }

  const name = current?.name || fallbackName
  const area = current?.branchArea || (outlets.length > 1 ? `${outlets.length} outlets` : "Main outlet")

  return (
    <div className="min-w-0 flex-1">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Switch outlet. Current: ${name}`}
        className={cn(
          "group -m-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-2xl px-2 py-1 text-left outline-none hover:bg-surface-high focus-visible:ring-[3px] focus-visible:ring-leaf",
          open && "bg-surface-high"
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-heading text-lg font-semibold leading-6 text-ink">{name}</span>
          <span className="block truncate text-sm text-ink-2">{area}</span>
        </span>
        <ChevronsUpDown className={cn("h-4 w-4 shrink-0 text-ink-2", open && "text-leaf")} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Your outlets"
            style={{ left: pos.left, top: pos.top, width: pos.width }}
            onKeyDown={onKeyDown}
            className="fixed z-[90] overflow-hidden rounded-3xl bg-surface-low p-2 text-ink shadow-[var(--float)] animate-in fade-in zoom-in-95 duration-150"
          >
            <p className="px-3 pb-1 pt-2 text-sm font-semibold text-ink-2">Your outlets</p>

            {outlets.length > 5 && (
              <div className="relative p-1 pb-2">
                <Search className="pointer-events-none absolute left-5 top-4 h-5 w-5 text-ink-2" />
                <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search outlets" aria-label="Search outlets" className="h-12 w-full rounded-[14px] !pl-12 pr-3 text-base outline-none" />
              </div>
            )}

            <ul role="listbox" aria-label="Outlets" className="max-h-[min(20rem,50dvh)] overflow-y-auto">
              {shown.length === 0 ? (
                <li className="px-3 py-6 text-center text-base text-ink-2">{outlets.length === 0 ? "No outlets yet" : `Nothing found for “${query}”`}</li>
              ) : (
                shown.map((o, i) => {
                  const isCurrent = o.slug === current?.slug
                  return (
                    <li key={o.id || o.slug} role="option" aria-selected={isCurrent}>
                      <button
                        type="button"
                        onClick={() => choose(o)}
                        onMouseMove={() => setActive(i)}
                        className={cn("flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left", isCurrent ? "bg-mist text-on-mist" : i === active && "bg-surface-mid")}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-semibold leading-6">{o.name}</span>
                          <span className={cn("block truncate text-sm leading-5", !isCurrent && "text-ink-2")}>{o.branchArea || o.slug}{o.isActive === false ? ", switched off" : ""}</span>
                        </span>
                        {isCurrent && <Check className="h-5 w-5 shrink-0" />}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>

            {onAdd && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onAdd()
                }}
                className="mt-1 flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-base font-semibold text-leaf hover:bg-surface-mid"
              >
                <Plus className="h-5 w-5" /> Add an outlet
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}

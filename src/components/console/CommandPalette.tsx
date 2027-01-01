import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { useModal } from "@/hooks/useModal"
import { Search } from "lucide-react"
import { CloseButton } from "@/components/ui/close-button"
import { Keys } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import type { CommandItem } from "./types"

/** Rank: label prefix > word prefix > substring > keyword hit. Returns -1 for no match. */
function score(item: CommandItem, q: string) {
  if (!q) return 0
  const label = item.label.toLowerCase()
  if (label.startsWith(q)) return 3
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 2
  if (label.includes(q)) return 1
  if (item.keywords?.toLowerCase().includes(q)) return 0.5
  return -1
}

export function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: CommandItem[] }) {
  const [query, setQuery] = React.useState("")
  const [active, setActive] = React.useState(0)
  const listRef = React.useRef<HTMLDivElement>(null)

  const modalRef = useModal(open, onClose)

  useOnChange(open, (isOpen) => {
    if (isOpen) {
      setQuery("")
      setActive(0)
    }
  })

  const results = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .map((i, order) => ({ i, s: score(i, q), order }))
      .filter((r) => r.s >= 0)
      .sort((a, b) => b.s - a.s || a.order - b.order)
      .map((r) => r.i)
  }, [items, query])

  useOnChange(query, () => setActive(0))
  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [active])

  if (!open) return null

  const run = (item?: CommandItem) => {
    if (!item) return
    onClose()
    // let the overlay unmount before navigating so focus/scroll-lock are released
    setTimeout(item.run, 0)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, results.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      run(results[active])
    }
  }

  let lastGroup = ""
  return (
    <div ref={modalRef} role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-[70] flex items-start justify-center px-3 pt-[10dvh]">
      <div className="absolute inset-0 bg-black/50 animate-in fade-in duration-150" onClick={onClose} />
      <div className="relative w-full max-w-[600px] overflow-hidden rounded-[28px] bg-surface-low text-ink shadow-[var(--float)] animate-in fade-in zoom-in-95 duration-200">
        <div className="m-3 mb-0 flex items-center gap-3 rounded-[20px] bg-surface-high px-4 focus-within:shadow-[inset_0_0_0_2px_var(--leaf)]">
          <Search className="h-5 w-5 shrink-0 text-ink-2" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search pages and actions"
            className="bare h-14 w-full !bg-transparent text-base !shadow-none outline-none"
            aria-label="Search pages and actions"
          />
          <CloseButton onClick={onClose} className="-mr-2" />
        </div>

        <div ref={listRef} className="max-h-[min(60dvh,460px)] overflow-y-auto p-3">
          {results.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <p className="font-heading text-xl font-semibold">Nothing found for “{query}”</p>
              <p className="mt-1 text-base text-ink-2">Try the name of a page, such as Menu or Reports.</p>
            </div>
          ) : (
            results.map((item, idx) => {
              const header = item.group !== lastGroup ? item.group : null
              lastGroup = item.group
              const Icon = item.icon
              return (
                <React.Fragment key={item.id}>
                  {header && <p className="px-3 pb-1 pt-3 text-sm font-semibold text-ink-2 first:pt-1">{header}</p>}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseMove={() => setActive(idx)}
                    onClick={() => run(item)}
                    className={cn("flex min-h-12 w-full items-center gap-3.5 rounded-2xl px-3 text-left text-base", idx === active && "bg-mist text-on-mist")}
                  >
                    <Icon className={cn("h-5 w-5 shrink-0", idx !== active && "text-ink-2")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.shortcut && <span className="max-sm:hidden"><Keys keys={item.shortcut} /></span>}
                  </button>
                </React.Fragment>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Keys } from "@/components/ui/kbd"
import { CommandPalette } from "./CommandPalette"
import { CHANGELOG } from "./changelog"
import { useConsoleUi } from "./useConsoleUi"
import type { CommandItem } from "./types"

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)
}

/**
 * Mounts the command palette, shortcut sheet and changelog, and listens for:
 *   Ctrl/⌘ K  palette      ?  shortcuts      G then <key>  go-to shortcuts
 */
export function ConsoleOverlays({
  items,
  goTo,
  shortcutRows,
}: {
  items: CommandItem[]
  goTo: Record<string, () => void>
  shortcutRows: { keys: string; label: string }[]
}) {
  const { palette, shortcuts, changelog, setPalette, setShortcuts, setChangelog } = useConsoleUi()

  React.useEffect(() => {
    let armed = false
    let timer = 0
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPalette(!useConsoleUi.getState().palette)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      if (e.key === "?") {
        setShortcuts(true)
        return
      }
      const k = e.key.toLowerCase()
      if (armed) {
        armed = false
        clearTimeout(timer)
        const fn = goTo[k]
        if (fn) {
          e.preventDefault()
          fn()
        }
        return
      }
      if (k === "g") {
        armed = true
        timer = window.setTimeout(() => (armed = false), 1200)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      clearTimeout(timer)
    }
  }, [goTo, setPalette, setShortcuts])

  return (
    <>
      <CommandPalette open={palette} onClose={() => setPalette(false)} items={items} />

      <Dialog open={shortcuts} onOpenChange={setShortcuts}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
          </DialogHeader>
          <ul className="divide-y divide-line">
            {shortcutRows.map((r) => (
              <li key={r.label} className="flex min-h-12 items-center justify-between gap-4 text-base">
                {r.label}
                <Keys keys={r.keys} />
              </li>
            ))}
          </ul>
          <DialogFooter><Button onClick={() => setShortcuts(false)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={changelog} onOpenChange={setChangelog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What’s new</DialogTitle>
          </DialogHeader>
          <div className="space-y-6">
            {CHANGELOG.map((c) => (
              <section key={c.date}>
                <h3 className="font-heading text-xl font-semibold leading-[26px]">{c.title}</h3>
                <p className="text-sm text-ink-2">{c.date}</p>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base leading-6 marker:text-ink-2">
                  {c.items.map((i) => <li key={i}>{i}</li>)}
                </ul>
              </section>
            ))}
          </div>
          <DialogFooter><Button onClick={() => setChangelog(false)}>Got it</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

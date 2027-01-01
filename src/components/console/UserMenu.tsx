import * as React from "react"
import { Tooltip } from "@/components/ui/tooltip"
import { ChevronsUpDown } from "lucide-react"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { useOutsidePress } from "@/hooks/useModal"
import { cn } from "@/lib/utils"

export interface MenuEntry {
  label: string
  icon: React.ElementType
  onSelect?: () => void
  href?: string
  shortcut?: string
  danger?: boolean
  /** Draw a divider above this entry */
  divider?: boolean
}

interface UserMenuProps {
  name: string
  email?: string
  roleLabel: string
  entries: MenuEntry[]
  collapsed?: boolean
}

/** Account popover anchored to the bottom of a sidebar. Opens upward, closes on outside click / Esc. */
export function UserMenu({ name, email, roleLabel, entries, collapsed }: UserMenuProps) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  useEscapeKey(open, () => setOpen(false))

  useOutsidePress(open, ref, () => setOpen(false))

  const initial = (name || "U").trim().charAt(0).toUpperCase()

  return (
    <div ref={ref} className="relative">
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute bottom-full z-50 mb-2 overflow-hidden rounded-[20px] bg-surface-low shadow-[var(--float)] p-2 animate-in fade-in slide-in-from-bottom-1 zoom-in-95 duration-150",
            collapsed ? "left-0 w-64" : "inset-x-0"
          )}
        >
          <div className="px-3 pb-2 pt-2.5">
            <p className="truncate text-[15px] font-semibold text-ink">{name}</p>
            {email && <p className="truncate text-sm text-ink-2">{email}</p>}
          </div>
          {entries.map((e) => {
            const Icon = e.icon
            const cls = cn(
              "flex w-full items-center gap-3 min-h-11 rounded-full px-3 py-2 text-left text-[15px]",
              e.danger ? "text-kokum hover:bg-kokum-soft hover:text-on-kokum-soft" : "text-ink hover:bg-surface-mid"
            )
            const inner = (
              <>
                <Icon className="h-5 w-5 shrink-0 text-ink-2" />
                <span className="flex-1">{e.label}</span>
                {e.shortcut && <span className="text-[13px] text-ink-2">{e.shortcut}</span>}
              </>
            )
            return (
              <React.Fragment key={e.label}>
                {e.divider && <div className="mx-2 my-1.5 h-px bg-line" />}
                {e.href ? (
                  <a role="menuitem" href={e.href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={cls}>
                    {inner}
                  </a>
                ) : (
                  <button
                    role="menuitem"
                    type="button"
                    className={cls}
                    onClick={() => {
                      setOpen(false)
                      e.onSelect?.()
                    }}
                  >
                    {inner}
                  </button>
                )}
              </React.Fragment>
            )
          })}
        </div>
      )}

      <Tooltip label={name} side="right" disabled={!collapsed || open} className="flex w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-full p-2 text-left hover:bg-surface-high",
          open && "bg-surface-high",
          collapsed && "justify-center"
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-haldi-soft font-heading text-lg font-semibold text-on-haldi-soft">
          {initial}
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ink">{name}</span>
              <span className="block truncate text-sm text-ink-2">{roleLabel}</span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          </>
        )}
      </button>
      </Tooltip>
    </div>
  )
}

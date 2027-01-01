import { Monitor, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useThemeStore, type ThemePreference } from '@/stores/useThemeStore'

const OPTIONS: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]

/** One-tap light/dark switch (icon button). */
export function ThemeToggle({ className }: { className?: string }) {
  const resolved = useThemeStore((s) => s.resolved)
  const toggle = useThemeStore((s) => s.toggle)
  const Icon = resolved === 'dark' ? Sun : Moon
  const label = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 outline-none hover:bg-surface-high hover:text-ink focus-visible:ring-[3px] focus-visible:ring-leaf', className)}
    >
      <Icon className="h-5 w-5" />
    </button>
  )
}

/** Light / Dark / System selector, for settings and account menus. */
export function ThemeSelect({ className }: { className?: string }) {
  const preference = useThemeStore((s) => s.preference)
  const setPreference = useThemeStore((s) => s.setPreference)
  return (
    <div role="radiogroup" aria-label="Theme" className={cn('inline-flex gap-0.5', className)}>
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={preference === id}
          onClick={() => setPreference(id)}
          className={cn('flex h-11 items-center gap-1.5 rounded-[8px] px-3.5 text-sm font-semibold transition-[border-radius,background-color] duration-[280ms] ease-[var(--spring)] first:rounded-l-[22px] last:rounded-r-[22px]', preference === id ? '!rounded-[22px] bg-leaf text-on-leaf' : 'bg-surface-high text-ink-2 hover:text-ink')}
        >
          <Icon className="h-[18px] w-[18px]" />
          {label}
        </button>
      ))}
    </div>
  )
}

/* eslint-disable react-refresh/only-export-components */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Inbox, Loader2, RefreshCw, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useModal } from '@/hooks/useModal'
import { errMsg } from '@/lib/api'
import { Banner, StatusBadge, TONE_SOFT, ToneShape, type StatusTone } from '@/components/ui/status'
import { toast } from '@/components/ui/toast'

// ── Page scaffolding ────────────────────────────────────────────────────────

export function Page({ title, description, actions, children, wide }: { title: string; description?: string; actions?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('sa-fade mx-auto w-full space-y-6', wide ? 'max-w-[1600px]' : 'max-w-[1360px]')}>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-page-title text-ink sm:text-[2rem] sm:leading-10">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-base text-ink-2">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

export function Panel({ title, description, actions, children, className, flush }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn('console-card min-w-0 rounded-3xl', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
          <div className="min-w-0">
            {title && <h2 className="text-section-title text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[15px] leading-[22px] text-ink-2">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn(flush ? 'pt-3' : 'p-4 sm:p-5', (title || actions) && !flush && 'pt-3 sm:pt-4')}>{children}</div>
    </section>
  )
}

// ── Stats ────────────────────────────────────────────────────────────────────

export interface DeltaProps { value: number | null | undefined; invert?: boolean }
export function Delta({ value, invert }: DeltaProps) {
  if (value === null || value === undefined) return <span className="text-sm text-ink-2">Nothing to compare</span>
  const up = value > 0
  const good = value === 0 ? null : invert ? !up : up
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-sm font-semibold tabular-nums',
        good === null ? 'bg-surface-mid text-ink-2' : good ? 'bg-mist text-leaf' : 'bg-kokum-soft text-kokum',
      )}
    >
      {value !== 0 && <Icon className="h-3 w-3" />}
      {Math.abs(value)}%
    </span>
  )
}

const STAT_TONES: Record<string, string> = { emerald: 'text-leaf', sky: 'text-neel', amber: 'text-haldi-ink', rose: 'text-kokum', violet: 'text-ink-2', zinc: 'text-ink-2' }

function StatBase({ label, value, hint, delta, invertDelta, icon: Icon, tone = 'emerald', loading, onClick, children }: {
  label: string; value: React.ReactNode; hint?: React.ReactNode; delta?: number | null; invertDelta?: boolean; icon?: React.ElementType
  tone?: 'emerald' | 'sky' | 'amber' | 'rose' | 'violet' | 'zinc'; loading?: boolean; onClick?: () => void; children?: React.ReactNode
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn('flex min-w-0 flex-col items-stretch justify-start rounded-3xl bg-surface-low p-4 text-left sm:p-5', onClick && 'cursor-pointer hover:bg-surface-mid')}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[15px] font-semibold leading-5 text-ink">{label}</p>
        {Icon && <Icon className={cn('h-5 w-5 shrink-0', STAT_TONES[tone])} aria-hidden />}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-2 gap-y-1">
        {loading ? <Skeleton className="h-8 w-24" /> : <p className="font-heading text-[1.625rem] font-semibold leading-8 tabular-nums text-ink sm:text-[2rem] sm:leading-9">{value}</p>}
        {delta !== undefined && !loading && <Delta value={delta} invert={invertDelta} />}
      </div>
      {hint && <p className="mt-1 text-sm leading-5 text-ink-2">{hint}</p>}
      {children}
    </Tag>
  )
}

export const Stat = React.memo(StatBase)

// ── Tiny primitives ──────────────────────────────────────────────────────────

export const Skeleton = React.memo(function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-surface-mid', className)} />
})

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'violet'
/** The platform's words for the six tones of components/ui/status */
const AS: Record<Tone, StatusTone> = { neutral: 'quiet', good: 'good', warn: 'care', bad: 'stop', info: 'hand', violet: 'turn' }
export function Pill({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: React.ReactNode; dot?: boolean; className?: string }) {
  return dot
    ? <StatusBadge tone={AS[tone]} className={className}>{children}</StatusBadge>
    : <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold leading-5', TONE_SOFT[AS[tone]], className)}>{children}</span>
}

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: 'good', TRIAL: 'info', GRACE_PERIOD: 'warn', PAST_DUE: 'warn', EXPIRED: 'bad', CANCELLED: 'neutral', HALTED: 'bad',
  SUSPENDED: 'warn', DEACTIVATED: 'bad', VERIFIED: 'good', UNVERIFIED: 'violet', REJECTED: 'bad',
  PAID: 'good', FAILED: 'bad', DRAFT: 'neutral', REFUNDED: 'neutral',
  OPEN: 'violet', IN_PROGRESS: 'info', WAITING: 'neutral', RESOLVED: 'good', CLOSED: 'neutral',
  LOW: 'neutral', MEDIUM: 'info', HIGH: 'warn', URGENT: 'bad',
  PROCESSED: 'good', DUPLICATE: 'neutral', IGNORED: 'neutral', REJECTED_: 'bad', SUCCESS: 'good', RUNNING: 'info',
  DELIVERED: 'good', SKIPPED: 'warn', PARTIAL: 'warn', COMPLETED: 'good', SENDING: 'info',
  OK: 'good', HEALTHY: 'good', DEGRADED: 'warn', DOWN: 'bad', NOT_CONFIGURED: 'neutral',
  INFO: 'info', WARNING: 'warn', CRITICAL: 'bad',
  GATEWAY: 'neutral', MANUAL: 'neutral',
}
/** Plain words where the stored status is not clear by itself */
const STATUS_WORDS: Record<string, string> = {
  GRACE_PERIOD: 'Payment late', PAST_DUE: 'Payment late', EXPIRED: 'Ended', HALTED: 'Stopped', DEACTIVATED: 'Closed', VERIFIED: 'Papers checked', UNVERIFIED: 'Papers not checked', REJECTED: 'Refused',
  WAITING: 'Waiting for them', RESOLVED: 'Solved', DRAFT: 'Not paid yet', PROCESSED: 'Done', DUPLICATE: 'Seen before', IGNORED: 'Not needed', SUCCESS: 'Finished', RUNNING: 'Running', PARTIAL: 'Some failed',
  OK: 'Working', HEALTHY: 'Working', DEGRADED: 'Slow', DOWN: 'Down', NOT_CONFIGURED: 'Not set up', INFO: 'News', WARNING: 'Warning', CRITICAL: 'Urgent', GATEWAY: 'Paid', MANUAL: 'Given by Pangat',
}
function StatusPillBase({ status, label }: { status?: string | null; label?: string }) {
  if (!status) return <Pill>None</Pill>
  const tone = STATUS_TONE[status] ?? 'neutral'
  return <Pill tone={tone} dot>{label ?? STATUS_WORDS[status] ?? status.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())}</Pill>
}

export const StatusPill = React.memo(StatusPillBase)

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} />
}

export function Empty({ title, hint, icon: Icon = Inbox, action }: { title: string; hint?: string; icon?: React.ElementType; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <ToneShape tone="quiet" icon={Icon} className="h-[72px] w-[72px]" />
      <p className="mt-2 font-heading text-xl font-semibold text-ink">{title}</p>
      {hint && <p className="max-w-sm text-base text-ink-2">{hint}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <ToneShape tone="stop" className="h-[72px] w-[72px]" />
      <p className="max-w-md text-base text-ink">{message}</p>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" /> Try again</Button>}
    </div>
  )
}

export function Notice({ tone = 'info', title, children }: { tone?: Tone; title?: string; children: React.ReactNode }) {
  return (
    <Banner tone={AS[tone]} title={title}><div>{children}</div></Banner>
  )
}

export function KV({ items, cols = 2 }: { items: { label: string; value: React.ReactNode }[]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3.5', cols === 1 ? 'grid-cols-1' : cols === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-sm text-ink-2">{i.label}</dt>
          <dd className="mt-0.5 break-words text-[15px] font-medium text-ink">{i.value ?? 'None'}</dd>
        </div>
      ))}
    </dl>
  )
}

// ── Tabs & toolbar ───────────────────────────────────────────────────────────

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: string; count?: number | null; hidden?: boolean }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('-mx-1 flex gap-2 overflow-x-auto px-1 pb-1', className)}>
      {tabs.filter((t) => !t.hidden).map((t) => (
        <button type="button"
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            'flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-semibold',
            value === t.id ? 'bg-mist text-on-mist' : 'bg-surface-mid text-ink-2 hover:text-ink',
          )}
        >
          {t.label}
          {t.count !== undefined && t.count !== null && <span className="text-sm font-medium tabular-nums opacity-80">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange, size = 'md' }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div role="radiogroup" className="inline-flex max-w-full gap-0.5 overflow-x-auto">
      {options.map((o) => (
        <button type="button"
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'shrink-0 whitespace-nowrap rounded-[8px] font-semibold transition-[border-radius,background-color] duration-[280ms] ease-[var(--spring)] first:rounded-l-[22px] last:rounded-r-[22px]',
            size === 'sm' ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-4 text-[15px]',
            value === o.id ? '!rounded-[22px] bg-leaf text-on-leaf' : 'bg-surface-high text-ink-2 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder = 'Search', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // Enter in a search box never submits the form around it (it could send a message on the Communications page)
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-full pl-11 pr-10 text-[15px] outline-none"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-2 text-ink-2 hover:text-ink">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export function FilterSelect({ label, value, onChange, options, className }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string }) {
  return (
    <label className={cn('relative block min-w-[132px] flex-1 sm:flex-none', className)}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'h-11 w-full cursor-pointer appearance-none rounded-full pl-4 pr-9 text-[15px] outline-none',
          value ? '!bg-mist font-semibold !text-on-mist' : '',
        )}
      >
        <option value="">{label}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-surface-mid text-ink">{o.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-2" />
    </label>
  )
}

/** A from and a to date that say what they are */
export function DateRange({ from, to, onFrom, onTo, max }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void; max?: string }) {
  const box = (label: string, value: string, set: (v: string) => void, lim: { min?: string; max?: string }) => (
    <label className="flex items-center gap-2 text-[15px] text-ink-2">{label}<input type="date" aria-label={`${label} date`} value={value} {...lim} onChange={(e) => set(e.target.value)} className="h-11 w-[158px] rounded-full px-4 text-[15px]" /></label>
  )
  return <div className="flex flex-wrap items-center gap-2">{box('From', from, onFrom, { max: to || max })}{box('To', to, onTo, { min: from || undefined, max })}</div>
}

export function Toolbar({ children, onReset, active }: { children: React.ReactNode; onReset?: () => void; active?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {active && onReset && (
        <button type="button" onClick={onReset} className="inline-flex h-10 items-center gap-1 rounded-full px-2.5 text-sm text-ink-2 hover:text-ink">
          <X className="h-3.5 w-3.5" /> Clear
        </button>
      )}
    </div>
  )
}

// ── Data table ───────────────────────────────────────────────────────────────

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => React.ReactNode
  sortKey?: string
  className?: string
  /** Rendered as the card title on phones instead of a label/value pair */
  primary?: boolean
  hideOnMobile?: boolean
  align?: 'right'
}

export function DataTable<T>({
  columns, rows, loading, error, onRetry, rowKey, onRowClick, sort, order, onSort, emptyTitle = 'Nothing here yet', emptyHint, emptyAction,
}: {
  columns: Column<T>[]; rows: T[] | undefined; loading?: boolean; error?: string | null; onRetry?: () => void; rowKey: (r: T) => string
  onRowClick?: (r: T) => void; sort?: string; order?: 'asc' | 'desc'; onSort?: (key: string) => void; emptyTitle?: string; emptyHint?: string; emptyAction?: React.ReactNode
}) {
  if (error && !rows?.length) return <ErrorState message={error} onRetry={onRetry} />
  const first = loading && !rows
  if (!first && rows && rows.length === 0) return <Empty title={emptyTitle} hint={emptyHint} action={emptyAction} />
  const primary = columns.find((c) => c.primary) ?? columns[0]
  return (
    <div className={cn('transition-opacity', loading && rows && 'opacity-60')}>
      {/* Desktop (the console sidebar leaves a tablet too little room for a wide table, so tablets get cards) */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[720px] text-[15px]">
          <thead>
            <tr className="border-b border-line">
              {columns.map((c) => {
                const sortable = Boolean(c.sortKey && onSort)
                const active = sortable && sort === c.sortKey
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('whitespace-nowrap px-4 py-2.5 text-left text-sm font-medium text-ink-2', c.align === 'right' && 'text-right', c.className)}>
                    {sortable ? (
                      <button type="button" onClick={() => onSort!(c.sortKey!)} className={cn('inline-flex items-center gap-1 hover:text-ink', active && 'text-ink')}>
                        {c.header}
                        {active ? (order === 'asc' ? <ArrowUpRight className="h-3 w-3 -rotate-45" /> : <ArrowDownRight className="h-3 w-3 rotate-[-45deg]" />) : <ChevronsUpDown className="h-3 w-3 opacity-50" />}
                      </button>
                    ) : c.header}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {first
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-line">
                    {columns.map((c) => <td key={c.key} className="px-3 py-3.5"><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}
                  </tr>
                ))
              : rows!.map((r) => (
                  <tr
                    key={rowKey(r)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn('border-b border-line transition-colors last:border-0', onRowClick && 'cursor-pointer hover:bg-surface-high focus-visible:bg-surface-high focus-visible:outline-none')}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn('px-4 py-3 align-middle text-ink', c === primary && 'min-w-[200px] [overflow-wrap:anywhere]', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.cell(r)}</td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {/* Phones: one card per row */}
      <div className="divide-y divide-line lg:hidden">
        {first
          ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-2 p-4"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-3/4" /></div>)
          : rows!.map((r) => (
              <div
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cn('space-y-2 p-4', onRowClick && 'cursor-pointer active:bg-surface-high')}
              >
                <div className="flex items-start justify-between gap-3 text-[15px] font-medium text-ink [overflow-wrap:anywhere] [&>*]:min-w-0">{primary.cell(r)}</div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  {columns.filter((c) => c !== primary && !c.hideOnMobile && c.header).map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-sm text-ink-2">{c.header}</dt>
                      <dd className="mt-0.5 truncate text-sm text-ink">{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
                {/* columns without a header are the row's actions: never truncate them */}
                {columns.filter((c) => c !== primary && !c.hideOnMobile && !c.header).map((c) => {
                  const cell = c.cell(r)
                  return cell ? <div key={c.key} className="flex flex-wrap items-center justify-end gap-2 pt-1">{cell}</div> : null
                })}
              </div>
            ))}
      </div>
    </div>
  )
}

export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (total === 0) return null
  const from = (page - 1) * limit + 1
  const to = Math.min(total, page * limit)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm text-ink-2">
      <span className="tabular-nums">{from} to {to} of {total.toLocaleString('en-IN')}</span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
        <span className="px-2 tabular-nums">{page} of {pages}</span>
        <Button variant="outline" size="icon" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  )
}

// ── Overlays ─────────────────────────────────────────────────────────────────

export function Modal({ open, onClose, title, description, children, footer, size = 'md' }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const ref = useModal(open, onClose)
  if (!open) return null
  const w = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size]
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()} className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4 animate-in fade-in-0">
      <div className={cn('flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface-low shadow-[var(--float)] animate-in slide-in-from-bottom-4 sm:rounded-[28px]', w)}>
        <header className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
          <div className="min-w-0">
            <h2 className="font-heading text-2xl font-semibold leading-[30px] text-ink">{title}</h2>
            {description && <p className="mt-1 text-[15px] leading-[22px] text-ink-2">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-surface-high"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 px-6 pb-6 pt-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ open, onClose, title, subtitle, children, width = 'max-w-xl' }: { open: boolean; onClose: () => void; title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; width?: string }) {
  const ref = useModal(open, onClose)
  if (!open) return null
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && onClose()} className="fixed inset-0 z-[60] flex justify-end bg-black/50 animate-in fade-in-0">
      <aside className={cn('flex h-full w-full flex-col bg-surface-low shadow-[var(--float)] animate-in slide-in-from-right-8 sm:rounded-l-[28px]', width)}>
        <header className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-2xl font-semibold leading-[30px] text-ink">{title}</h2>
            {subtitle && <div className="mt-1 text-[15px] leading-[22px] text-ink-2">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-surface-high"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
      </aside>
    </div>,
    document.body,
  )
}

/** Renders children at the document root so fixed-position UI is never trapped by a transformed ancestor. */
export function Portal({ children }: { children: React.ReactNode }) {
  return createPortal(children, document.body)
}

// ── Forms ────────────────────────────────────────────────────────────────────

const field = 'w-full rounded-[14px] bg-surface-high px-4 text-base text-ink placeholder:text-ink-2 outline-none transition-shadow disabled:opacity-60'

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-sm font-medium text-kokum">{error}</span> : hint ? <span className="mt-1.5 block text-sm text-ink-2">{hint}</span> : null}
    </label>
  )
}
export const TextInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, 'h-12', className)} {...p} />)
TextInput.displayName = 'TextInput'
export const TextArea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, 'min-h-[88px] py-2.5', className)} {...p} />)
TextArea.displayName = 'TextArea'
export function SelectInput({ value, onChange, options, className, disabled }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string; disabled?: boolean }) {
  return (
    <div className="relative">
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cn(field, 'h-12 cursor-pointer appearance-none pr-10', className)}>
        {options.map((o) => <option key={o.value} value={o.value} className="bg-surface-mid text-ink">{o.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-2" />
    </div>
  )
}

/** Runs an async action with a spinner, toasting the failure. Resolves true on success. */
export function useAction() {
  const [busy, setBusy] = React.useState(false)
  const run = React.useCallback(async (fn: () => Promise<unknown>, success?: string): Promise<boolean> => {
    setBusy(true)
    try {
      await fn()
      if (success) toast.success(success)
      return true
    } catch (e) {
      toast.error(errMsg(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, run }
}

/** Confirmation with an optional mandatory reason: used for every consequential action. */
interface ConfirmProps {
  open: boolean; onClose: () => void; title: string; description?: string; confirmLabel: string; tone?: 'default' | 'danger'; reasonLabel?: string; requireReason?: boolean
  onConfirm: (reason: string) => Promise<boolean | void> | boolean | void; children?: React.ReactNode
}
export function ConfirmDialog(props: ConfirmProps) {
  // mounted only while open, so the reason field starts empty every time
  return props.open ? <ConfirmBody {...props} /> : null
}
function ConfirmBody({ open, onClose, title, description, confirmLabel, tone = 'default', reasonLabel = 'Reason', requireReason, onConfirm, children }: ConfirmProps) {
  const [reason, setReason] = React.useState('')
  const { busy, run } = useAction()
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const ok = await run(async () => {
      const r = await onConfirm(reason.trim())
      if (r === false) throw new Error('Action was not completed')
    })
    if (ok) onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Not now</Button>
          <Button type="submit" form="sa-confirm" variant={tone === 'danger' ? 'destructive' : 'default'} disabled={busy || (requireReason && reason.trim().length < 3)}>
            {busy && <Spinner />} {confirmLabel}
          </Button>
        </>
      }
    >
      <form id="sa-confirm" onSubmit={submit} className="space-y-3">
        {children}
        <Field label={`${reasonLabel}${requireReason ? '' : ' (optional)'}`} hint="Saved in the audit log.">
          <TextArea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="" className="min-h-[72px]" />
        </Field>
      </form>
    </Modal>
  )
}

export function CredentialModal({ open, onClose, title, name, email, password }: { open: boolean; onClose: () => void; title: string; name: string; email: string; password: string }) {
  const [copied, setCopied] = React.useState(false)
  return (
    <Modal open={open} onClose={onClose} title={title} description="You see this password once. They choose their own when they first sign in." size="sm" footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-3 text-sm">
        <KV cols={1} items={[{ label: 'User', value: `${name}, ${email}` }]} />
        <div className="flex items-center gap-2 rounded-2xl border border-leaf bg-mist p-3">
          <code className="min-w-0 flex-1 break-all tabular-nums text-[15px] text-leaf">{password}</code>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard?.writeText(password).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              })
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function PermHint({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl bg-surface-mid px-3 py-2 text-sm text-ink-2">{children}</p>
}

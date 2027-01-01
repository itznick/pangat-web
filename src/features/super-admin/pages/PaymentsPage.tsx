/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sa } from '../api'
import { useCsvExport } from '../useCsvExport'
import { useFetch, useListState, usePerms } from '../hooks'
import { ago, dateOnly, dateTime, dayEndIso, dayStartIso, daysAgoDay, daysAgoIso, inr, num, titleCase } from '../format'
import { DataTable, DateRange, Drawer, ErrorState, FilterSelect, KV, Notice, Page, Pager, Panel, Pill, SearchBox, Segmented, Skeleton, Spinner, Stat, StatusPill, Tabs, TextInput, Toolbar } from '../ui/kit'
import { BarChart, Donut, SERIES } from '../ui/charts'

type Tab = 'transactions' | 'revenue' | 'reconciliation' | 'reports'

export function PaymentsPage() {
  const { can } = usePerms()
  const [tab, setTab] = React.useState<Tab>('transactions')
  return (
    <Page title="Payments" description="Money from restaurants to Pangat. Recorded only when Razorpay confirms it.">
      <Notice tone="info">A payment appears only after a signed message from Razorpay. You can look, check and download, but nobody can mark one as paid.</Notice>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'transactions', label: 'Payments' }, { id: 'revenue', label: 'Trends' }, { id: 'reconciliation', label: 'Checks' }, { id: 'reports', label: 'Downloads', hidden: !can('payments.export') }]} />
      {tab === 'transactions' && <Transactions />}
      {tab === 'revenue' && <Revenue />}
      {tab === 'reconciliation' && <Reconciliation />}
      {tab === 'reports' && <Reports />}
    </Page>
  )
}

function Transactions() {
  const navigate = useNavigate()
  const st = useListState({ status: '', method: '', from: '', to: '' }, { sort: 'date', order: 'desc' })
  const list = useFetch(() => sa.payments({ ...st.params, from: dayStartIso(st.filters.from), to: dayEndIso(st.filters.to) }), [JSON.stringify(st.params)])
  const [open, setOpen] = React.useState<any | null>(null)
  const t = list.data?.totals
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Collected" value={inr(t?.paid)} loading={!t} hint="With GST" />
        <Stat label="Failed" value={inr(t?.failed)} tone="rose" loading={!t} />
        <Stat label="Refunded" value={inr(t?.refunded)} tone="violet" loading={!t} hint="Confirmed by Razorpay" />
      </div>
      <Panel flush>
        <div className="px-4 pt-4 sm:px-5">
          <Toolbar onReset={st.reset} active={st.active}>
            <SearchBox value={st.q} onChange={st.setQ} placeholder="Search invoice or restaurant" className="w-full sm:w-[300px]" />
            <FilterSelect label="Status" value={st.filters.status} onChange={(v) => st.setFilter('status', v)} options={[{ value: 'PAID', label: 'Paid' }, { value: 'FAILED', label: 'Failed' }, { value: 'DRAFT', label: 'Pending' }, { value: 'REFUNDED', label: 'Refunded' }]} className="w-[140px]" />
            <FilterSelect label="Method" value={st.filters.method} onChange={(v) => st.setFilter('method', v)} options={['upi', 'card', 'netbanking', 'wallet', 'emandate'].map((m) => ({ value: m, label: titleCase(m) }))} className="w-[140px]" />
            <DateRange from={st.filters.from} to={st.filters.to} onFrom={(v) => st.setFilter('from', v)} onTo={(v) => st.setFilter('to', v)} />
          </Toolbar>
        </div>
        <div className="mt-3">
          <DataTable
            rows={list.data?.items}
            loading={list.loading}
            error={list.error}
            onRetry={list.reload}
            rowKey={(r: any) => r.id}
            onRowClick={setOpen}
            sort={st.sort}
            order={st.order}
            onSort={st.toggleSort}
            emptyTitle="No payments yet"
            emptyHint="They appear once Razorpay confirms them."
            columns={[
              { key: 'inv', header: 'Invoice', primary: true, cell: (r: any) => <span className="tabular-nums text-sm">{r.invoice_number}</span> },
              { key: 'org', header: 'Restaurant', sortKey: 'restaurant', cell: (r: any) => <div><p className="font-medium text-ink">{r.organization_name}</p><p className="text-sm text-ink-2">{r.plan_name}</p></div> },
              { key: 'st', header: 'Status', sortKey: 'status', cell: (r: any) => <StatusPill status={r.status} label={r.status === 'DRAFT' ? 'Pending' : undefined} /> },
              { key: 'amt', header: 'Amount', sortKey: 'amount', align: 'right', cell: (r: any) => <div><p>{inr(r.total_amount, { decimals: 2 })}</p>{r.refunded_amount > 0 && <p className="text-sm text-ink-2">−{inr(r.refunded_amount, { decimals: 2 })} refunded</p>}</div> },
              { key: 'm', header: 'How', cell: (r: any) => r.payment_method ? titleCase(r.payment_method) : '–' },
              { key: 'ref', header: 'Razorpay number', hideOnMobile: true, cell: (r: any) => <span className="tabular-nums text-sm text-ink-2">{r.razorpay_payment_id ?? '–'}</span> },
              { key: 'd', header: 'Date', sortKey: 'date', cell: (r: any) => <span className="text-ink-2">{dateOnly(r.paid_at ?? r.created_at)}</span> },
            ]}
          />
        </div>
        {list.data && <Pager page={list.data.page} limit={list.data.limit} total={list.data.total} onPage={st.setPage} />}
      </Panel>
      <Drawer open={open !== null} onClose={() => setOpen(null)} title={open?.invoice_number ?? ''} subtitle={open && <StatusPill status={open.status} label={open.status === 'DRAFT' ? 'Pending' : undefined} />}>
        {open && (
          <div className="space-y-5">
            <KV cols={1} items={[
              { label: 'Restaurant', value: <button className="text-leaf hover:underline" onClick={() => navigate(`/super-admin/restaurants/${open.organization_id}?tab=billing`)}>{open.organization_name}</button> },
              { label: 'Plan', value: open.plan_name },
              { label: 'Paid through', value: titleCase(open.gateway) },
              { label: 'Razorpay payment number', value: <code className="break-all text-sm">{open.razorpay_payment_id ?? '–'}</code> },
              { label: 'Razorpay invoice number', value: <code className="break-all text-sm">{open.razorpay_invoice_id ?? '–'}</code> },
              { label: 'Method', value: open.payment_method ? titleCase(open.payment_method) : '–' },
              { label: 'Before GST', value: inr(open.base_amount, { decimals: 2 }) },
              { label: 'GST', value: inr(open.tax_amount, { decimals: 2 }) },
              { label: 'Total', value: <b>{inr(open.total_amount, { decimals: 2 })}</b> },
              { label: 'Billing period', value: `${dateOnly(open.billing_period_start)} to ${dateOnly(open.billing_period_end)}` },
              { label: 'Paid at', value: dateTime(open.paid_at) },
              { label: 'Created', value: dateTime(open.created_at) },
              ...(open.failure_reason ? [{ label: 'Why it failed', value: <span className="text-kokum">{open.failure_reason}</span> }] : []),
              ...(open.refunded_amount > 0 ? [{ label: 'Refunded', value: `${inr(open.refunded_amount, { decimals: 2 })} on ${dateTime(open.refunded_at)}` }] : []),
            ]} />
            <Notice tone="neutral">Nobody can change this record. Its status comes from Razorpay.</Notice>
          </div>
        )}
      </Drawer>
    </div>
  )
}

function Revenue() {
  const [days, setDays] = React.useState('90')
  const range = React.useMemo(() => ({ from: daysAgoIso(Number(days)), to: new Date().toISOString() }), [days])
  const o = useFetch<any>(() => sa.paymentsOverview(range), [days])
  if (o.error && !o.data) return <Panel><ErrorState message={o.error} onRetry={o.reload} /></Panel>
  const d = o.data
  const bucket = d?.range.bucket
  const label = (b: string) => new Date(`${b}T00:00:00`).toLocaleDateString('en-IN', bucket === 'month' ? { month: 'short', year: '2-digit' } : { day: '2-digit', month: 'short' })
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Segmented size="sm" value={days} onChange={setDays} options={[{ id: '30', label: '30 days' }, { id: '90', label: '90 days' }, { id: '365', label: '12 months' }]} /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Collected" value={inr(d?.kpi.collected, { compact: true })} loading={!d} hint={`${num(d?.kpi.paid_count)} payments`} />
        <Stat label="Of which GST" value={inr(d?.kpi.collected_tax, { compact: true })} tone="sky" loading={!d} hint={`${inr(d?.kpi.collected_base, { compact: true })} before GST`} />
        <Stat label="Failed" value={num(d?.kpi.failed_count)} tone="rose" loading={!d} hint={`${inr(d?.kpi.failed_amount)} not collected`} />
        <Stat label="Expected each month" value={inr(d?.recurring.mrr, { compact: true })} tone="violet" loading={!d} hint={`${num(d?.recurring.subscribers)} paying restaurants, before GST`} />
        <Stat label="Refunded" value={inr(d?.kpi.refunded)} tone="violet" loading={!d} />
        <Stat label="Waiting to be paid" value={num(d?.pending.draft_invoices)} tone="amber" loading={!d} />
        <Stat label="Paying late" value={num(d?.pending.awaiting_payment)} tone="amber" loading={!d} hint="In their extra days" />
      </div>
      <Panel title="Money collected" description="With GST">{!d ? <Skeleton className="h-[220px]" /> : <BarChart ariaLabel="Money collected" data={d.series.map((r: any) => ({ label: label(r.bucket), value: r.amount }))} format={(n) => inr(n, { compact: true })} height={220} />}</Panel>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="How they paid">{!d ? <Skeleton className="h-[150px]" /> : d.byMethod.length === 0 ? <p className="py-8 text-center text-sm text-ink-2">No payments in this period.</p> : <Donut slices={d.byMethod.map((m: any, i: number) => ({ label: titleCase(m.method), value: m.n, color: SERIES[i] }))} center={{ value: d.byMethod.reduce((a: number, m: any) => a + m.n, 0), label: 'payments' }} />}</Panel>
        <Panel title="By plan">{!d ? <Skeleton className="h-[150px]" /> : d.byPlan.length === 0 ? <p className="py-8 text-center text-sm text-ink-2">No payments in this period.</p> : <Donut slices={d.byPlan.map((m: any, i: number) => ({ label: m.plan, value: Math.round(m.amount), color: SERIES[i] }))} center={{ value: inr(d.byPlan.reduce((a: number, m: any) => a + m.amount, 0), { compact: true }), label: 'collected' }} />}</Panel>
      </div>
    </div>
  )
}

function Reconciliation() {
  const r = useFetch<any>(() => sa.reconciliation(), [])
  const navigate = useNavigate()
  if (r.error && !r.data) return <Panel><ErrorState message={r.error} onRetry={r.reload} /></Panel>
  if (!r.data) return <Skeleton className="h-64 w-full" />
  return (
    <div className="space-y-4">
      <Notice tone={r.data.healthy ? 'good' : 'warn'} title={r.data.healthy ? 'Everything adds up' : 'Some checks need a look'}>
        Checked {ago(r.data.checkedAt)}. We compare invoices, plans and the messages from Razorpay. If something is wrong, fix it in Razorpay or on the plan.
      </Notice>
      {r.data.checks.map((c: any) => (
        <Panel key={c.key} title={<span className="flex items-center gap-2">{c.count === 0 ? <CheckCircle2 className="h-4 w-4 text-leaf" /> : c.severity === 'INFO' ? <Info className="h-4 w-4 text-neel" /> : <AlertTriangle className={`h-4 w-4 ${c.severity === 'CRITICAL' ? 'text-kokum' : 'text-haldi-ink'}`} />}{c.title}</span>} description={c.description} actions={<Pill tone={c.count === 0 ? 'good' : c.severity === 'CRITICAL' ? 'bad' : c.severity === 'WARNING' ? 'warn' : 'info'}>{c.count === 0 ? 'Clear' : `${c.count}${c.count >= 20 ? '+' : ''} found`}</Pill>} flush>
          {c.count > 0 && (
            <ul className="mt-3 divide-y divide-line">
              {c.items.slice(0, 8).map((it: any, i: number) => (
                <li key={i}>
                  <button disabled={!it.organization_id} onClick={() => it.organization_id && navigate(`/super-admin/restaurants/${it.organization_id}`)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-left text-sm enabled:hover:bg-surface-high">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{it.organization_name ?? it.invoice_number ?? it.event_type}</span>
                    <span className="text-ink-2">{it.invoice_number ?? it.error ?? (it.current_period_end ? `period ended ${dateOnly(it.current_period_end)}` : '')}</span>
                    {it.amount !== undefined && <span className="tabular-nums">{inr(it.amount, { decimals: 2 })}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ))}
    </div>
  )
}

function Reports() {
  const [from, setFrom] = React.useState(() => daysAgoDay(30))
  const [to, setTo] = React.useState(() => daysAgoDay(0))
  const csv = useCsvExport()
  const go = (kind: 'payments' | 'revenue-by-month' | 'subscriptions') => csv.run(kind, 'rows', kind === 'payments' ? { from: dayStartIso(from), to: dayEndIso(to) } : {})
  const cards = [
    { kind: 'payments' as const, title: 'Every payment', desc: 'Every invoice with its GST split, refunds and Razorpay number.' },
    { kind: 'revenue-by-month' as const, title: 'Money by month', desc: 'Collected each month, before GST and GST.' },
    { kind: 'subscriptions' as const, title: 'Who is on which plan', desc: 'Every restaurant, its plan and when it ends.' },
  ]
  return (
    <div className="space-y-4">
      <Panel title="Dates" description="For “Every payment”">
        <div className="flex flex-wrap items-center gap-2"><TextInput type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-[160px]" aria-label="From" /><span className="text-ink-2">to</span><TextInput type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-[160px]" aria-label="To" /></div>
      </Panel>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {cards.map((c) => (
          <section key={c.kind} className="console-card flex flex-col rounded-2xl p-5">
            <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-2xl bg-mist text-leaf"><FileSpreadsheet className="h-[18px] w-[18px]" /></span>
            <h3 className="text-[15px] font-semibold text-ink">{c.title}</h3>
            <p className="mt-1 flex-1 text-sm text-ink-2">{c.desc}</p>
            <Button className="mt-4" variant="outline" onClick={() => go(c.kind)} disabled={csv.exporting}>{csv.running === c.kind ? <Spinner /> : <Download className="h-4 w-4" />} Download</Button>
          </section>
        ))}
      </div>
      <p className="text-sm text-ink-2">Every download is recorded. The list is in <Link to="/super-admin/monitoring?tab=data" className="text-leaf hover:underline">Monitoring, Backups</Link>.</p>
    </div>
  )
}

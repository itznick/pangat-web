/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { useNavigate } from 'react-router'
import { Activity, AlertTriangle, ArrowRight, Building2, CheckCircle2, CircleDollarSign, Clock, CreditCard, Database, Inbox, LifeBuoy, Percent, RefreshCw, Receipt, ShoppingBag, Store, TrendingDown, UserCheck, Users, Webhook } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sa } from '../api'
import { useFetch, usePerms } from '../hooks'
import { ago, dateTime, daysAgoDay, daysAgoIso, inr, isoDay, num, pct } from '../format'
import { ErrorState, FilterSelect, Page, Panel, Pill, Segmented, Skeleton, Stat, StatusPill, DateRange, DataTable } from '../ui/kit'
import { BarChart, Donut, LineChart, SERIES, StackedBar } from '../ui/charts'

const PRESETS = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: '365', label: '12 months' },
  { id: 'custom', label: 'Pick dates' },
]

const bucketLabel = (b: string, bucket: string) => {
  const d = new Date(`${b}T00:00:00`)
  return bucket === 'month' ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export function OverviewPage() {
  const navigate = useNavigate()
  const { can } = usePerms()
  const [preset, setPreset] = React.useState('30')
  const [from, setFrom] = React.useState(() => daysAgoDay(30))
  const [to, setTo] = React.useState(isoDay(new Date()))
  const [compare, setCompare] = React.useState('previous')

  const range = React.useMemo(() => {
    if (preset === 'custom') {
      const end = new Date(`${to}T00:00:00`)
      end.setDate(end.getDate() + 1)
      return { from: new Date(`${from}T00:00:00`).toISOString(), to: end.toISOString() }
    }
    return { from: daysAgoIso(Number(preset)), to: new Date().toISOString() }
  }, [preset, from, to])

  // a preset window ends "now" on every poll, so new orders show up; a custom range is fixed
  const d = useFetch<any>(() => sa.dashboard({ ...(preset === 'custom' ? range : { from: daysAgoIso(Number(preset)), to: new Date().toISOString() }), compare }), [preset, range.from, range.to, compare], { pollMs: 120000 })
  const data = d.data
  const bucket = data?.range.bucket ?? 'day'
  const labels = (data?.series.current ?? []).map((r: any) => bucketLabel(r.bucket, bucket))
  const prev = data?.series.previous as any[] | null

  const series = (key: string, name: string) => [
    { name, data: (data?.series.current ?? []).map((r: any) => r[key]) },
    ...(prev ? [{ name: 'Previous period', data: (data?.series.current ?? []).map((_: any, i: number) => prev[i]?.[key] ?? 0), dashed: true, muted: true, color: 'var(--sa-muted)' }] : []),
  ]

  const s = data?.subscriptions
  const h = data?.health
  const healthy = h && h.database.ok && h.webhookFailures24h === 0 && h.errors24h < 20
  const L = d.loading && !data

  return (
    <Page
      title="Overview"
      description="Is it working, is it growing, and who needs us?"
      actions={
        <>
          <Segmented size="sm" options={PRESETS} value={preset} onChange={setPreset} />
          <FilterSelect label="Compare" value={compare} onChange={setCompare} options={[{ value: 'previous', label: 'Against the time before' }, { value: 'year', label: 'Against last year' }, { value: 'none', label: 'No comparison' }]} className="w-[236px]" />
          <Button variant="outline" size="icon" onClick={d.reload} aria-label="Refresh" disabled={d.loading}><RefreshCw className={`h-4 w-4 ${d.loading ? 'animate-spin' : ''}`} /></Button>
        </>
      }
    >
      {preset === 'custom' && (
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} max={isoDay(new Date())} />
      )}
      {d.error && !data && <Panel><ErrorState message={d.error} onRetry={d.reload} /></Panel>}

      {/* Health strip */}
      <button onClick={() => can('monitoring.view') && navigate('/super-admin/monitoring')} className="console-card flex w-full flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl px-4 py-3 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          {L || !h ? <Skeleton className="h-5 w-32" /> : <><span className={`h-2.5 w-2.5 rounded-full ${healthy ? 'bg-leaf' : h?.database.ok ? 'bg-haldi' : 'bg-kokum'}`} />{healthy ? 'Everything is working' : h?.database.ok ? 'Something needs a look' : 'The database is not answering'}</>}
        </span>
        {h && (
          <>
            <Metric icon={Database} label="Database" value={h.database.ok ? `${h.database.latencyMs} ms` : 'Down'} />
            <Metric icon={Activity} label="API" value={`${Math.round(h.api.p95Ms)} ms`} />
            <Metric icon={AlertTriangle} label="Errors, 24 hours" value={String(h.errors24h)} bad={h.errors24h > 0} />
            <Metric icon={Webhook} label="Payment messages refused" value={String(h.webhookFailures24h)} bad={h.webhookFailures24h > 0} />
            <Metric icon={Clock} label="Running for" value={`${Math.floor(h.uptimeSeconds / 3600)} h ${Math.floor((h.uptimeSeconds % 3600) / 60)} min`} />
          </>
        )}
        <ArrowRight className="ml-auto hidden h-4 w-4 text-ink-2 sm:block" />
      </button>

      {/* Restaurants and people */}
      <Section title="Restaurants and people">
        <Stat label="Restaurants" icon={Building2} value={num(data?.restaurants.total)} loading={L} hint={`${num(data?.restaurants.verified)} with papers checked`} onClick={() => navigate('/super-admin/restaurants')} />
        <Stat label="New" icon={UserCheck} tone="sky" value={num(data?.restaurants.newInPeriod.value)} delta={data?.restaurants.newInPeriod.deltaPct} loading={L} hint="In this period" />
        <Stat label="In use" icon={CheckCircle2} value={num(data?.restaurants.active)} loading={L} hint={`${num(data?.restaurants.inactive)} not in use, ${num(data?.restaurants.suspended)} suspended`} onClick={() => navigate('/super-admin/restaurants')} />
        <Stat label="Outlets" icon={Store} tone="violet" value={num(data?.outlets.total)} loading={L} hint={`${num(data?.outlets.active)} active, ${num(data?.outlets.newInPeriod.value)} new`} onClick={() => navigate('/super-admin/outlets')} />
        <Stat label="People" icon={Users} tone="zinc" value={num(data?.users.total)} loading={L} hint={`${num(data?.users.active)} active, ${num(data?.users.signedInPeriod.value)} signed in`} onClick={() => can('users.view') && navigate('/super-admin/users')} />
      </Section>

      {/* Subscriptions */}
      <Section title="Plans">
        <Stat label="Paying" icon={CreditCard} value={num(s?.active)} loading={L} hint={`${num(s?.grace)} paying late`} onClick={() => navigate('/super-admin/subscriptions')} />
        <Stat label="On trial" icon={Clock} tone="sky" value={num(s?.trial)} loading={L} hint={`${num(s?.trialsStarted.value)} started`} delta={s?.trialsStarted.deltaPct} onClick={() => navigate('/super-admin/subscriptions')} />
        <Stat label="Ended" icon={AlertTriangle} tone="rose" value={num(s?.expired)} loading={L} hint={`${num(s?.cancelled)} cancelled, ${num(s?.halted)} stopped`} onClick={() => navigate('/super-admin/subscriptions')} />
        <Stat label="Trials that paid" icon={Percent} tone="emerald" value={pct(s?.conversionRate)} loading={L} hint={s ? `${s.trialsConverted} of ${s.trialsStarted.value} trials` : ''} />
        <Stat label="Stopped paying" icon={TrendingDown} tone="amber" value={pct(s?.churnRate)} loading={L} hint={s ? `${s.churned} paid plans lapsed in period` : ''} />
      </Section>

      {/* Money & orders */}
      <Section title="Money and orders">
        <Stat label="Money collected" icon={CircleDollarSign} value={inr(data?.revenue.collected.value, { compact: true })} delta={data?.revenue.collected.deltaPct} loading={L} hint={`${num(data?.revenue.payments.value)} payments, with GST`} onClick={() => can('payments.view') && navigate('/super-admin/payments')} />
        <Stat label="Failed payments" icon={AlertTriangle} tone="rose" value={num(data?.revenue.failedCount.value)} delta={data?.revenue.failedCount.deltaPct} invertDelta loading={L} hint={`${inr(data?.revenue.failedAmount)} not collected`} onClick={() => can('payments.view') && navigate('/super-admin/payments')} />
        <Stat label="Pending payments" icon={Clock} tone="amber" value={num(data?.revenue.pending)} loading={L} hint={`${num(s?.grace)} renewals not paid yet`} />
        <Stat label="Orders" icon={ShoppingBag} tone="sky" value={num(data?.orders.inPeriod.value)} delta={data?.orders.inPeriod.deltaPct} loading={L} hint={`${num(data?.orders.total)} in all, ${num(data?.orders.open)} open now`} />
        <Stat label="Restaurants’ sales" icon={Receipt} tone="violet" value={inr(data?.orders.gmv.value, { compact: true })} delta={data?.orders.gmv.deltaPct} loading={L} hint="Paid orders, less refunds" />
      </Section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="Orders a day" description="All restaurants">
          {L ? <Skeleton className="h-[240px] w-full" /> : <LineChart ariaLabel="Orders a day, all restaurants" labels={labels} series={series('orders', 'Orders')} />}
        </Panel>
        <Panel title="Where every restaurant stands" description="Right now">
          {L ? <Skeleton className="h-[170px] w-full" /> : (
            <Donut size={150} center={{ value: num((s?.active ?? 0) + (s?.trial ?? 0) + (s?.expired ?? 0) + (s?.cancelled ?? 0) + (s?.grace ?? 0) + (s?.halted ?? 0)), label: 'restaurants' }}
              slices={[
                { label: 'Active', value: s?.active ?? 0, color: SERIES[2] },
                { label: 'Trial', value: s?.trial ?? 0, color: SERIES[0] },
                { label: 'Payment late', value: s?.grace ?? 0, color: SERIES[3] },
                { label: 'Ended', value: s?.expired ?? 0, color: SERIES[7] },
                { label: 'Cancelled', value: s?.cancelled ?? 0, color: SERIES[6] },
                ...((s?.halted ?? 0) > 0 ? [{ label: 'Stopped', value: s.halted, color: SERIES[1] }] : []),
              ]} />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Money collected" description="From plans. Confirmed by Razorpay.">
          {L ? <Skeleton className="h-[200px] w-full" /> : <BarChart ariaLabel="Money collected" data={(data?.series.current ?? []).map((r: any) => ({ label: bucketLabel(r.bucket, bucket), value: r.revenue }))} format={(n) => inr(n, { compact: true })} />}
        </Panel>
        <Panel title="New restaurants" description="New per period, total restaurants as the line">
          {L ? <Skeleton className="h-[200px] w-full" /> : (
            <LineChart ariaLabel="New restaurants" labels={labels} area series={[{ name: 'Total restaurants', data: (data?.series.current ?? []).map((r: any) => r.restaurants_cumulative) }, { name: 'New', data: (data?.series.current ?? []).map((r: any) => r.signups), color: 'var(--sa-s1)' }]} height={200} />
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="Restaurants that sell most" description="In this period" flush actions={<Button variant="ghost" size="sm" onClick={() => navigate('/super-admin/restaurants')}>All restaurants <ArrowRight className="h-3.5 w-3.5" /></Button>}>
          <DataTable
            loading={L}
            rows={data?.topRestaurants}
            rowKey={(r: any) => r.id}
            onRowClick={(r: any) => navigate(`/super-admin/restaurants/${r.id}`)}
            emptyTitle="No orders in this period"
            columns={[
              { key: 'n', header: 'Restaurant', primary: true, cell: (r: any) => <span className="font-medium">{r.name}</span> },
              { key: 'o', header: 'Orders', align: 'right', cell: (r: any) => num(r.orders) },
              { key: 'g', header: 'Sales', align: 'right', cell: (r: any) => inr(r.gmv) },
            ]}
          />
        </Panel>
        <Panel title="Needs you">
          <ul className="space-y-1.5">
            <Quick icon={Inbox} label="New demo requests" value={data?.leads?.NEW ?? 0} to="/super-admin/leads" show={can('leads.manage')} />
            <Quick icon={LifeBuoy} label="Open help requests" value={data?.support.open ?? 0} to="/super-admin/support" show={can('support.view')} />
            <Quick icon={Clock} label="On trial" value={s?.trial ?? 0} to="/super-admin/subscriptions" show={can('subscriptions.view')} />
            <Quick icon={AlertTriangle} label="Plans that ended" value={s?.expired ?? 0} to="/super-admin/subscriptions" show={can('subscriptions.view')} />
          </ul>
        </Panel>
      </div>

      <Panel title="Just now" flush>
        {L ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div> : (data?.activity?.length ?? 0) === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-2">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.activity.map((a: any, i: number) => (
              <li key={i} className="flex items-start gap-3 px-5 py-3 text-sm">
                <span className="mt-0.5"><StatusPill status={a.kind === 'admin' ? 'INFO' : a.severity} label={a.kind === 'admin' ? 'Admin' : 'Event'} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-ink">{a.summary}</p>
                  {a.organization_name && <button onClick={() => a.organization_id && navigate(`/super-admin/restaurants/${a.organization_id}`)} className="block min-h-7 max-w-full text-left text-sm text-leaf hover:underline">{a.organization_name}</button>}
                </div>
                <time className="shrink-0 text-sm text-ink-2" title={dateTime(a.created_at)}>{ago(a.created_at)}</time>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {s && (
        <Panel title="Where every restaurant stands">
          <StackedBar ariaLabel="Plans by status" segments={[
            { label: 'Active', value: s.active, color: SERIES[2] }, { label: 'Trial', value: s.trial, color: SERIES[0] }, { label: 'Payment late', value: s.grace, color: SERIES[3] },
            { label: 'Ended', value: s.expired, color: SERIES[7] }, { label: 'Cancelled', value: s.cancelled, color: SERIES[6] },
          ]} />
          {s.byPlan.length > 0 && <p className="mt-3 text-sm text-ink-2">By plan: {s.byPlan.map((p: any) => `${p.plan} ${p.n}`).join(', ')}</p>}
        </Panel>
      )}
    </Page>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 text-sm font-semibold text-ink-2">{title}</h2>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-5">{children}</div>
    </section>
  )
}

function Metric({ icon: Icon, label, value, bad }: { icon: React.ElementType; label: string; value: string; bad?: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-sm text-ink-2">
      <Icon className="h-3.5 w-3.5" />
      {label}
      <b className={`tabular-nums ${bad ? 'text-kokum' : 'text-ink'}`}>{value}</b>
    </span>
  )
}

function Quick({ icon: Icon, label, value, to, show, hint }: { icon: React.ElementType; label: string; value: number; to: string; show: boolean; hint?: string }) {
  const navigate = useNavigate()
  if (!show) return null
  return (
    <li>
      <button onClick={() => navigate(to)} className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-surface-high">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-mid text-ink-2"><Icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1 text-sm text-ink">{label}{hint && <span className="block text-sm text-ink-2">{hint}</span>}</span>
        <Pill tone={value > 0 ? 'warn' : 'neutral'}>{value}</Pill>
      </button>
    </li>
  )
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { toast } from '@/components/ui/toast'
import { useNavigate } from 'react-router'
import { Check, Download, Minus, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { errMsg } from '@/lib/api'
import { sa } from '../api'
import { useFetch, useListState, usePerms } from '../hooks'
import { ago, dateOnly, inr, num, titleCase } from '../format'
import { DataTable, Field, FilterSelect, Modal, Notice, Page, Pager, Panel, Pill, SearchBox, SelectInput, Skeleton, Spinner, Stat, StatusPill, Tabs, TextArea, TextInput, Toolbar, useAction } from '../ui/kit'
import { useCsvExport } from '../useCsvExport'
import { FEATURE_LABEL, invalidatePlans, usePlans } from '../shared'
import { CouponsTab } from './CouponsTab'

const CHIPS = [['', 'All'], ['ACTIVE', 'Active'], ['TRIAL', 'Trial'], ['GRACE_PERIOD', 'Payment late'], ['EXPIRED', 'Ended'], ['CANCELLED', 'Cancelled']]

export function SubscriptionsPage() {
  const { can } = usePerms()
  const [tab, setTab] = React.useState<'subs' | 'plans' | 'coupons'>('subs')
  return (
    <Page title="Plans" description="Who pays for what, what each plan holds, and discounts.">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'subs', label: 'Subscriptions' }, { id: 'plans', label: 'Plans' }, { id: 'coupons', label: 'Coupons' }]} />
      {tab === 'subs' ? <SubsTab canExport={can('payments.export')} /> : tab === 'plans' ? <PlansTab /> : <CouponsTab />}
    </Page>
  )
}

function SubsTab({ canExport }: { canExport: boolean }) {
  const navigate = useNavigate()
  const st = useListState({ status: '', plan: '', source: '' }, { sort: 'end', order: 'asc' })
  const list = useFetch(() => sa.subscriptions(st.params), [JSON.stringify(st.params)])
  const plans = usePlans()
  const sum = list.data?.summary
  const counts = sum?.counts ?? {}

  const csv = useCsvExport()
  const exportCsv = () => csv.run('subscriptions', 'subscriptions', { status: st.filters.status, plan: st.filters.plan, source: st.filters.source, q: st.q })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Paying" value={num(counts.ACTIVE)} loading={!sum} onClick={() => st.setFilter('status', 'ACTIVE')} />
        <Stat label="On trial" value={num(counts.TRIAL)} tone="sky" loading={!sum} onClick={() => st.setFilter('status', 'TRIAL')} />
        <Stat label="Payment late" value={num(counts.GRACE_PERIOD ?? 0)} tone="amber" loading={!sum} hint={counts.PAST_DUE ? `${num(counts.PAST_DUE)} more past due` : 'Renewal not paid yet'} onClick={() => st.setFilter('status', 'GRACE_PERIOD')} />
        <Stat label="Ended" value={num(counts.EXPIRED)} tone="rose" loading={!sum} hint={`${num(counts.CANCELLED)} cancelled`} onClick={() => st.setFilter('status', 'EXPIRED')} />
        <Stat label="Ending in 7 days" value={num(sum?.expiringIn7Days)} tone="violet" loading={!sum} hint={sum?.withoutSubscription ? `${sum.withoutSubscription} restaurants have no plan` : 'Paid and trial'} />
      </div>
      <Panel flush>
        <div className="space-y-3 px-4 pt-4 sm:px-5">
          <div className="flex flex-wrap gap-1.5">
            {CHIPS.map(([v, l]) => (
              <button type="button" key={v} onClick={() => st.setFilter('status', v)} className={`min-h-9 rounded-full px-3 py-2 text-sm font-medium transition-colors ${st.filters.status === v ? 'bg-mist text-leaf ring-1 ring-leaf' : 'bg-surface-mid text-ink-2 hover:text-ink'}`}>{l}{v && counts[v] !== undefined ? `, ${counts[v]}` : ''}</button>
            ))}
          </div>
          <Toolbar onReset={st.reset} active={st.active}>
            <SearchBox value={st.q} onChange={st.setQ} placeholder="Search restaurant or owner email" className="w-full sm:w-[320px]" />
            <FilterSelect label="Plan" value={st.filters.plan} onChange={(v) => st.setFilter('plan', v)} options={(plans.data?.plans ?? []).map((p) => ({ value: p.code, label: p.name }))} className="w-[200px]" />
            <FilterSelect label="How" value={st.filters.source} onChange={(v) => st.setFilter('source', v)} options={[{ value: 'GATEWAY', label: 'Paid' }, { value: 'MANUAL', label: 'Given by Pangat' }, { value: 'TRIAL', label: 'Trial' }]} className="w-[170px]" />
            {canExport && <Button variant="outline" onClick={exportCsv} disabled={csv.exporting}><Download className="h-4 w-4" /> Download</Button>}
          </Toolbar>
        </div>
        <div className="mt-3">
          <DataTable
            rows={list.data?.items}
            loading={list.loading}
            error={list.error}
            onRetry={list.reload}
            rowKey={(r: any) => r.id}
            onRowClick={(r: any) => navigate(`/super-admin/restaurants/${r.organization_id}?tab=subscription`)}
            sort={st.sort}
            order={st.order}
            onSort={st.toggleSort}
            emptyTitle="No plan matches"
            columns={[
              { key: 'name', header: 'Restaurant', sortKey: 'name', primary: true, cell: (r: any) => <div><p className="font-medium text-ink">{r.organization_name}</p><p className="text-sm text-ink-2">{r.owner_email}</p></div> },
              { key: 'plan', header: 'Plan', sortKey: 'plan', cell: (r: any) => <div><p>{r.plan_name}</p><p className="text-sm text-ink-2">{inr(r.base_price)}/{r.billing_interval === 'YEARLY' ? 'yr' : 'mo'}</p></div> },
              { key: 'status', header: 'Status', sortKey: 'status', cell: (r: any) => <div className="flex flex-wrap gap-1"><StatusPill status={r.effective_status} />{r.cancel_at_period_end && <Pill tone="warn">Will not renew</Pill>}</div> },
              { key: 'src', header: 'How', cell: (r: any) => <Pill tone={r.source === 'MANUAL' ? 'violet' : r.source === 'GATEWAY' ? 'info' : 'neutral'}>{r.source === 'TRIAL' ? 'Trial' : r.source === 'MANUAL' ? 'Given by Pangat' : 'Paid'}</Pill> },
              { key: 'end', header: 'Ends', sortKey: 'end', cell: (r: any) => <div><p>{dateOnly(r.current_period_end)}</p><p className={`text-sm ${r.days_left < 0 ? 'text-kokum' : r.days_left <= 7 ? 'text-haldi-ink' : 'text-ink-2'}`}>{r.days_left < 0 ? `Ended ${ago(r.current_period_end)}` : `${r.days_left} day${r.days_left === 1 ? '' : 's'} left`}</p></div> },
              { key: 'paid', header: 'Last paid', hideOnMobile: true, cell: (r: any) => <span className="text-ink-2">{r.last_paid_at ? ago(r.last_paid_at) : 'Never'}</span> },
            ]}
          />
        </div>
        {list.data && <Pager page={list.data.page} limit={list.data.limit} total={list.data.total} onPage={st.setPage} />}
      </Panel>
    </div>
  )
}

const GROUPS: { id: string; title: string; note: string }[] = [
  { id: 'COMMERCIAL', title: 'Plans on sale', note: 'Customers see these. Prices are without GST.' },
  { id: 'FOUNDING', title: 'Founding 10 (not public)', note: '20% below list for the first 12 paid months, under a written price-lock agreement. Never assigned automatically: a founder assigns one by hand, with the agreement reference as the reason.' },
  { id: 'TRIAL', title: 'Free trial plan', note: 'What every new restaurant gets for 14 days.' },
  { id: 'CUSTOM', title: 'Custom plans', note: 'Created by an operator (for example a negotiated Enterprise deal).' },
  { id: 'LEGACY', title: 'Old plans (hidden)', note: 'No longer offered. Kept because restaurants may still be on them: their price, limits and features are unchanged, and nobody is moved automatically.' },
]
const FAMILY_ORDER = ['MINI', 'STARTER', 'GROWTH', 'ENTERPRISE']

function PlansTab() {
  const { can } = usePerms()
  const plans = usePlans()
  const capacity = useFetch(() => sa.capacity(), [])
  const founding = useFetch(() => sa.founding(), [])
  const [editing, setEditing] = React.useState<any | 'new' | null>(null)
  const features = (plans.data?.features ?? []).map((f) => f.feature_key as string)
  // keys with nothing built behind them: shown, but cannot be newly sold (the API refuses them too)
  const unavailable = new Set((plans.data?.features ?? []).filter((f) => f.available === false).map((f) => f.feature_key as string))
  const all = plans.data?.plans ?? []
  const inGroup = (g: string) => all
    .filter((p) => (p.group ?? 'CUSTOM') === g)
    .sort((a, b) => (FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family)) || (a.billingInterval === b.billingInterval ? 0 : a.billingInterval === 'MONTHLY' ? -1 : 1) || a.basePrice - b.basePrice)
  const trial = plans.data?.trial
  return (
    <div className="space-y-6">
      <div className="flex justify-end">{can('plans.manage') && <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New plan</Button>}</div>

      {trial && (
        <Panel title="Free trial" description="What a new restaurant starts with. Change it in Settings. Trials already running stay as they are.">
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-ink-2">Trial plan</dt><dd className="font-medium text-ink">{trial.plan?.name ?? trial.planCode}{!trial.planFound && <Pill tone="bad" className="ml-2">Plan is missing</Pill>}</dd></div>
            <div><dt className="text-ink-2">Length</dt><dd className="font-medium text-ink">{trial.plan?.trial_days ?? trial.defaultTrialDays} days</dd></div>
            <div><dt className="text-ink-2">Holds</dt><dd className="font-medium text-ink">{trial.plan ? `${trial.plan.max_outlets} outlet, ${trial.plan.max_tables_per_outlet} tables, ${trial.plan.max_staff_per_outlet} people` : '–'}</dd></div>
            <div><dt className="text-ink-2">After the trial</dt><dd className="font-medium text-ink">{trial.graceDays}-day grace, then read-only. Reminder {trial.reminderDays} days before the end.</dd></div>
          </dl>
        </Panel>
      )}

      {plans.loading && !plans.data ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div> : (
        GROUPS.map((g) => {
          const rows = inGroup(g.id)
          if (!rows.length) return null
          return (
            <section key={g.id} aria-label={g.title} className="space-y-3">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">{g.title} <span className="font-normal text-ink-2">({rows.length})</span></h2>
                <p className="text-sm text-ink-2">{g.note}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                {rows.map((p) => <PlanCard key={p.id} p={p} unavailable={unavailable} canEdit={can('plans.manage')} onEdit={() => setEditing(p)} />)}
              </div>
            </section>
          )
        })
      )}

      {plans.data && (
        <Panel title="What each plan has" description="To change one restaurant, open it." flush>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-line"><th className="px-4 py-2.5 text-left text-sm font-semibold text-ink-2">Feature</th>{plans.data!.plans.filter((p) => p.isActive && p.group === 'COMMERCIAL' && p.billingInterval === 'MONTHLY').map((p) => <th key={p.id} className="px-3 py-2.5 text-center text-sm font-semibold text-ink-2">{p.name}</th>)}</tr></thead>
              <tbody>
                {features.map((f) => (
                  <tr key={f} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 text-ink">{FEATURE_LABEL[f] ?? f}{unavailable.has(f) && <span className="ml-2 text-sm text-ink-2">(not built yet, not sold)</span>}</td>
                    {plans.data!.plans.filter((p) => p.isActive && p.group === 'COMMERCIAL' && p.billingInterval === 'MONTHLY').map((p) => <td key={p.id} className="px-3 py-2.5 text-center">{(p.features as string[]).includes(f) ? <Check className="mx-auto h-4 w-4 text-leaf" /> : <Minus className="mx-auto h-4 w-4 text-ink-2" />}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Almost full, or over" description="Restaurants using 80% or more of a limit. Nothing is deleted when they are over. They just cannot add more.">
          {capacity.loading && !capacity.data ? <Skeleton className="h-24" /> : !capacity.data?.length ? <p className="py-3 text-sm text-ink-2">No restaurant is close to a limit.</p> : (
            <ul className="divide-y divide-line">
              {capacity.data.map((c) => (
                <li key={c.organizationId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{c.organizationName}</p><p className="text-sm text-ink-2">{c.planName}</p></div>
                  <div className="flex flex-wrap gap-1.5">{c.flags.map((f: any) => <Pill key={f.label} tone={f.over ? 'bad' : 'warn'}>{f.label}: {f.used}/{f.limit}</Pill>)}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Founding 10" description="Our first ten partners. Give this plan from the restaurant’s own page, with the agreement number as the reason.">
          {founding.loading && !founding.data ? <Skeleton className="h-24" /> : (
            <>
              <p className="mb-2 text-sm text-ink"><span className="font-semibold tabular-nums">{founding.data?.slotsUsed ?? 0}</span> of {founding.data?.slotsTotal ?? 10} places used</p>
              {!founding.data?.grants.length ? <p className="py-2 text-sm text-ink-2">No restaurant is on a Founding plan yet.</p> : (
                <ul className="divide-y divide-line">
                  {founding.data.grants.map((g) => (
                    <li key={g.organization_id} className="py-2.5 text-sm">
                      <p className="font-medium text-ink">{g.organization_name}</p>
                      <p className="text-ink-2">{g.plan_name}, {inr(g.base_price)}/{g.billing_interval === 'YEARLY' ? 'yr' : 'mo'} + GST, {titleCase(String(g.status))}, assigned {dateOnly(g.assigned_at)}{g.assigned_by ? ` by ${g.assigned_by}` : ''}</p>
                      <p className="text-sm text-haldi-ink">Look at the price again after 12 paid months.</p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>
      </div>
      {editing && <PlanEditor plan={editing === 'new' ? null : editing} features={features} unavailable={unavailable} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); invalidatePlans() }} />}
    </div>
  )
}

function PlanCard({ p, unavailable, canEdit, onEdit }: { p: any; unavailable: Set<string>; canEdit: boolean; onEdit: () => void }) {
  const total = p.subscribers?.total ?? 0
  return (
    <section className={`console-card flex flex-col rounded-2xl p-5 ${p.isActive ? '' : 'opacity-60'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-ink">{p.name}</h3>
          <p className="tabular-nums text-sm text-ink-2">{p.code}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          <Pill tone={p.billingInterval === 'YEARLY' ? 'violet' : 'info'}>{p.billingInterval === 'YEARLY' ? 'Annual' : 'Monthly'}</Pill>
          {p.isPublic === false ? <Pill tone="neutral">Hidden</Pill> : <Pill tone="good">Public</Pill>}
          {!p.isActive && <Pill tone="neutral">Retired</Pill>}
        </div>
      </div>
      <p className="mt-3 font-heading text-2xl font-semibold tabular-nums text-ink">{inr(p.basePrice)}<span className="text-sm font-normal text-ink-2"> / {p.billingInterval === 'YEARLY' ? 'year' : 'month'}</span></p>
      <p className="text-sm text-ink-2">+ {p.taxPercentage}% GST, {p.trialDays ?? 14}-day trial</p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[['Outlets', p.maxOutlets], ['Tables / outlet', p.maxTablesPerOutlet], ['Staff / outlet', p.maxStaffPerOutlet]].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl bg-surface-mid px-1 py-2"><dd className="text-base font-semibold tabular-nums text-ink">{(v as number) === -1 ? '∞' : v}</dd><dt className="text-sm text-ink-2">{l}</dt></div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap gap-1.5">{(p.features as string[]).map((f) => <Pill key={f} tone={unavailable.has(f) ? 'neutral' : 'good'}>{FEATURE_LABEL[f] ?? f}{unavailable.has(f) ? ' (not built)' : ''}</Pill>)}</div>
      <div className="mt-auto space-y-2 pt-4 text-sm text-ink-2">
        <p>
          {total} restaurant{total === 1 ? '' : 's'} on it now{Object.keys(p.subscribers?.byStatus ?? {}).length ? ` (${Object.entries(p.subscribers.byStatus).map(([k, v]) => `${v} ${titleCase(k).toLowerCase()}`).join(', ')})` : ''}
          {p.everSubscribed > total && <>, {p.everSubscribed} ever</>}
        </p>
        {p.overLimitCount > 0 && <p className="text-kokum">{p.overLimitCount} above this plan's limits</p>}
        <div className="flex items-center justify-between gap-2">
          {p.everSubscribed > 0 ? <span className="text-sm text-haldi-ink">Already sold, so the price stays</span> : <span />}
          {canEdit && <Button variant="outline" size="sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Change</Button>}
        </div>
      </div>
    </section>
  )
}

function PlanEditor({ plan, features, unavailable, onClose, onSaved }: { plan: any | null; features: string[]; unavailable: Set<string>; onClose: () => void; onSaved: () => void }) {
  const { busy, run } = useAction()
  const [f, setF] = React.useState({
    code: plan?.code ?? '', name: plan?.name ?? '', description: plan?.description ?? '', billingInterval: plan?.billingInterval ?? 'MONTHLY', basePrice: String(plan?.basePrice ?? ''),
    taxPercentage: String(plan?.taxPercentage ?? 18), trialDays: String(plan?.trialDays ?? 14), maxOutlets: String(plan?.maxOutlets ?? 1), maxTablesPerOutlet: String(plan?.maxTablesPerOutlet ?? 15),
    maxStaffPerOutlet: String(plan?.maxStaffPerOutlet ?? 5), sacCode: plan?.sacCode ?? '', razorpayPlanId: plan?.razorpayPlanId ?? '', features: (plan?.features as string[]) ?? ['QR_ORDERING', 'KDS'],
    isActive: plan?.isActive ?? true, isPublic: plan?.isPublic ?? true,
  })
  const [err, setErr] = React.useState<string | null>(null)
  const [ack, setAck] = React.useState(false)
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  // A plan that customers are, or ever were, on is a commercial record: its price, billing period and GST rate are not edited in place
  const sold = Number(plan?.everSubscribed ?? 0)
  const termsChanged = !!plan && sold > 0 && (Number(f.basePrice) !== Number(plan.basePrice) || f.billingInterval !== plan.billingInterval || Number(f.taxPercentage) !== Number(plan.taxPercentage))
  const limit = (k: 'maxOutlets' | 'maxTablesPerOutlet' | 'maxStaffPerOutlet', label: string) => (
    <Field label={label} hint="-1 means no limit"><TextInput type="number" min={-1} value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>
  )
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    const body: any = {
      name: f.name.trim(), description: f.description.trim() || undefined, billingInterval: f.billingInterval, basePrice: Number(f.basePrice), taxPercentage: Number(f.taxPercentage), trialDays: Number(f.trialDays),
      maxOutlets: Number(f.maxOutlets), maxTablesPerOutlet: Number(f.maxTablesPerOutlet), maxStaffPerOutlet: Number(f.maxStaffPerOutlet), sacCode: f.sacCode.trim() || undefined,
      razorpayPlanId: f.razorpayPlanId.trim() || undefined, features: f.features, isPublic: f.isPublic,
    }
    if (plan) body.isActive = f.isActive
    if (plan && termsChanged && ack) body.acknowledgeSubscriberImpact = true
    // the code is set when a plan is created; an update may not send it (the API refuses unknown fields)
    if (!plan) body.code = f.code.trim().toUpperCase()
    try {
      let over: any[] = []
      const ok = await run(async () => {
        const r: any = await (plan ? sa.updatePlan(plan.id, body) : sa.createPlan(body))
        over = r?.overLimitOrganisations ?? []
        return r
      }, plan ? 'Plan updated' : 'Plan created')
      // Lowering a limit never deletes anything: say who is now above it (they simply cannot add more until they are within the limit)
      if (ok && over.length) toast.info(`${over.length} restaurant${over.length === 1 ? ' is' : 's are'} now above this plan's limits and cannot add more until they are within them: ${over.slice(0, 3).map((o) => o.name).join(', ')}${over.length > 3 ? '…' : ''}`)
      if (ok) onSaved()
    } catch (x) {
      setErr(errMsg(x))
    }
  }
  const invalid = (termsChanged && !ack) || !f.name.trim() || f.basePrice === '' || Number(f.basePrice) < 0 || (!plan && !/^[A-Za-z0-9_]{2,}$/.test(f.code.trim()))
  return (
    <Modal open onClose={onClose} title={plan ? `Edit ${plan.name}` : 'New plan'} description="New limits and features reach restaurants on this plan at once. The price of a sold plan stays. To change it, make a new plan and move them." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Not now</Button><Button type="submit" form="sa-plan" disabled={busy || invalid}>{busy && <Spinner />} {plan ? 'Save changes' : 'Create plan'}</Button></>}>
      <form id="sa-plan" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Plan code" hint={plan ? 'Cannot be changed' : 'Letters, numbers, underscore. e.g. PRO'}><TextInput value={f.code} disabled={!!plan} onChange={(e) => set('code', e.target.value)} /></Field>
          <Field label="Name"><TextInput value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={100} /></Field>
        </div>
        <Field label="Description"><TextArea value={f.description} onChange={(e) => set('description', e.target.value)} className="min-h-[60px]" /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Field label="Paid"><SelectInput value={f.billingInterval} onChange={(v) => set('billingInterval', v)} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' }]} /></Field>
          <Field label="Price in rupees, before GST"><TextInput type="number" min={0} step="0.01" value={f.basePrice} onChange={(e) => set('basePrice', e.target.value)} /></Field>
          <Field label="GST %"><TextInput type="number" min={0} step="0.01" value={f.taxPercentage} onChange={(e) => set('taxPercentage', e.target.value)} /></Field>
          <Field label="Trial (days)"><TextInput type="number" min={0} value={f.trialDays} onChange={(e) => set('trialDays', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{limit('maxOutlets', 'Max outlets')}{limit('maxTablesPerOutlet', 'Tables per outlet')}{limit('maxStaffPerOutlet', 'Staff per outlet')}</div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Included features</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {features.map((k) => (
              <label key={k} className={`flex items-center gap-2.5 rounded-2xl border border-line px-3 py-2 text-sm ${unavailable.has(k) && !f.features.includes(k) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                <input type="checkbox" className="h-4 w-4 accent-leaf" disabled={unavailable.has(k) && !f.features.includes(k)} checked={f.features.includes(k)} onChange={(e) => set('features', e.target.checked ? [...f.features, k] : f.features.filter((x: string) => x !== k))} />
                {FEATURE_LABEL[k] ?? k}{unavailable.has(k) && <span className="ml-auto text-sm text-ink-2">not built yet</span>}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="SAC code"><TextInput value={f.sacCode} onChange={(e) => set('sacCode', e.target.value)} /></Field>
          <Field label="Razorpay plan number" hint="Optional"><TextInput value={f.razorpayPlanId} onChange={(e) => set('razorpayPlanId', e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-leaf" checked={f.isPublic} onChange={(e) => set('isPublic', e.target.checked)} /> Restaurants can see it</label>
          {plan && <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-leaf" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} /> In use, can be given</label>}
        </div>
        {plan && sold > 0 && (
          <Notice tone="warn" title={`${plan.subscribers?.total ?? 0} restaurant${(plan.subscribers?.total ?? 0) === 1 ? ' is' : 's are'} on this plan now (${sold} ever)`}>
            Changing limits or features changes what they get right away; anyone above a lowered limit keeps their data but cannot add more. Price, billing period and GST are locked once a plan has been sold: create a new plan for new terms.
            {termsChanged && (
              <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-leaf" checked={ack} onChange={(e) => setAck(e.target.checked)} /> Change the price of a sold plan anyway. This is saved in the audit log.</label>
            )}
          </Notice>
        )}
        {plan && !f.isActive && <Notice tone="warn">New restaurants will not see this plan. Those on it keep it until their paid time ends.</Notice>}
        {err && <Notice tone="bad">{err}</Notice>}
      </form>
    </Modal>
  )
}

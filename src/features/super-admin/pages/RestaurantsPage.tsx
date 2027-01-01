/* eslint-disable @typescript-eslint/no-explicit-any */
import { useNavigate } from 'react-router'
import { BadgeCheck, Download, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sa } from '../api'
import { useFetch, useListState, usePerms } from '../hooks'
import { useProvisionStore } from '../useProvisionStore'
import { ago, dateOnly, inr, num } from '../format'
import { DataTable, FilterSelect, Page, Pager, Panel, SearchBox, StatusPill, Toolbar } from '../ui/kit'
import { usePlans } from '../shared'
import { useCsvExport } from '../useCsvExport'

const STATUS = ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }))
const SUBS = [['TRIAL', 'Trial'], ['ACTIVE', 'Active'], ['GRACE_PERIOD', 'Payment late'], ['EXPIRED', 'Ended'], ['CANCELLED', 'Cancelled'], ['NONE', 'No plan']].map(([value, label]) => ({ value, label }))

export function OnboardingBar({ percent }: { percent: number }) {
  return (
    <div className="flex min-w-[96px] items-center gap-2" title={`${percent}% of set-up steps done`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-mid"><div className={`h-full rounded-full ${percent === 100 ? 'bg-leaf' : percent >= 60 ? 'bg-neel' : 'bg-haldi'}`} style={{ width: `${percent}%` }} /></div>
      <span className="w-8 text-right text-sm tabular-nums text-ink-2">{percent}%</span>
    </div>
  )
}

export function RestaurantsPage() {
  const navigate = useNavigate()
  const { can } = usePerms()
  const provision = useProvisionStore()
  const st = useListState({ status: '', verification: '', subscription: '', plan: '', onboarding: '' }, { sort: 'created', order: 'desc' })
  const list = useFetch(() => sa.restaurants(st.params), [JSON.stringify(st.params), provision.version])
  const plans = usePlans(can('subscriptions.view'))
  const csv = useCsvExport()
  const exportCsv = () => {
    const { sort, order, q, status, verification, subscription, plan } = st.params
    return csv.run('restaurants', 'restaurants', { sort, order, q, status, verification, subscription, plan } as Record<string, string | number>)
  }

  return (
    <Page
      title="Restaurants"
      description="Find any restaurant and see at once if it is healthy."
      actions={
        <>
          {can('exports.manage') && <Button variant="outline" onClick={exportCsv} disabled={csv.exporting}><Download className="h-4 w-4" /> Download</Button>}
          {can('restaurants.provision') && <Button onClick={provision.openNew}><Plus className="h-4 w-4" /> Add restaurant</Button>}
        </>
      }
    >
      <Panel flush>
        <div className="space-y-3 px-4 pt-4 sm:px-5">
          <Toolbar onReset={st.reset} active={st.active}>
            <SearchBox value={st.q} onChange={st.setQ} placeholder="Search name, owner, email or phone" className="w-full sm:w-[340px]" />
            <FilterSelect label="Account" value={st.filters.status} onChange={(v) => st.setFilter('status', v)} options={STATUS} className="w-[160px]" />
            <FilterSelect label="Plan status" value={st.filters.subscription} onChange={(v) => st.setFilter('subscription', v)} options={SUBS} className="w-[170px]" />
            {plans.data && <FilterSelect label="Plan" value={st.filters.plan} onChange={(v) => st.setFilter('plan', v)} options={plans.data.plans.map((p) => ({ value: p.code, label: p.name }))} className="w-[190px]" />}
            <FilterSelect label="Papers" value={st.filters.verification} onChange={(v) => st.setFilter('verification', v)} options={[{ value: 'VERIFIED', label: 'Checked' }, { value: 'UNVERIFIED', label: 'Not checked' }, { value: 'REJECTED', label: 'Papers refused' }]} className="w-[160px]" />
            <FilterSelect label="Set-up" value={st.filters.onboarding} onChange={(v) => st.setFilter('onboarding', v)} options={[{ value: 'COMPLETE', label: 'Done' }, { value: 'INCOMPLETE', label: 'Not done' }]} className="w-[150px]" />
          </Toolbar>
        </div>
        <div className="mt-3">
          <DataTable
            rows={list.data?.items}
            loading={list.loading}
            error={list.error}
            onRetry={list.reload}
            rowKey={(r: any) => r.id}
            onRowClick={(r: any) => navigate(`/super-admin/restaurants/${r.id}`)}
            sort={st.sort}
            order={st.order}
            onSort={st.toggleSort}
            emptyTitle={st.active ? 'No restaurant matches' : 'No restaurants yet'}
            emptyHint={st.active ? 'Remove a filter to see more.' : 'Add the first one to begin.'}
            columns={[
              {
                key: 'name', header: 'Restaurant', sortKey: 'name', primary: true,
                cell: (r: any) => (
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium text-ink">{r.name}{r.verification_status === 'VERIFIED' && <BadgeCheck className="h-4 w-4 text-neel" aria-label="Papers checked" />}</p>
                    <p className="truncate text-sm text-ink-2">{r.owner_name ?? '–'}, {r.owner_email ?? '–'}</p>
                  </div>
                ),
              },
              { key: 'status', header: 'Account', cell: (r: any) => <StatusPill status={r.status} /> },
              { key: 'sub', header: 'Plan', cell: (r: any) => (r.subscription_status ? <div><StatusPill status={r.subscription_status} /><p className="mt-0.5 whitespace-nowrap text-sm text-ink-2">{r.plan_name}</p></div> : <span className="text-ink-2">None</span>) },
              { key: 'outlets', header: 'Outlets', sortKey: 'outlets', align: 'right', cell: (r: any) => <span>{r.outlets}</span> },
              { key: 'orders', header: 'Orders, 30 days', sortKey: 'orders', align: 'right', cell: (r: any) => num(r.orders_30d) },
              { key: 'gmv', header: 'Sales', sortKey: 'gmv', align: 'right', cell: (r: any) => inr(r.gmv, { compact: true }) },
              { key: 'ob', header: 'Set-up', className: 'hidden 2xl:table-cell', cell: (r: any) => <OnboardingBar percent={r.onboarding.percent} /> },
              { key: 'act', header: 'Last order', sortKey: 'activity', cell: (r: any) => <span className="text-ink-2">{ago(r.last_order_at)}</span> },
              { key: 'created', header: 'Joined', sortKey: 'created', hideOnMobile: true, className: 'hidden 2xl:table-cell', cell: (r: any) => <span className="text-ink-2">{dateOnly(r.created_at)}</span> },
            ]}
          />
        </div>
        {list.data && <Pager page={list.data.page} limit={list.data.limit} total={list.data.total} onPage={st.setPage} />}
      </Panel>
    </Page>
  )
}

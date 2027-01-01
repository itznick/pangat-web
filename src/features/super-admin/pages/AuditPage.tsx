/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { useNavigate } from 'react-router'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sa } from '../api'
import { useFetch, useListState } from '../hooks'
import { useCsvExport } from '../useCsvExport'
import { ago, dateTime, dayEndIso, dayStartIso, titleCase } from '../format'
import { DataTable, DateRange, Drawer, FilterSelect, KV, Notice, Page, Pager, Panel, Pill, SearchBox, Toolbar } from '../ui/kit'


export function AuditPage() {
  const navigate = useNavigate()
  const st = useListState({ category: '', action: '', from: '', to: '' }, { limit: 30 })
  const list = useFetch(() => sa.audit({ ...st.params, from: dayStartIso(st.filters.from), to: dayEndIso(st.filters.to) }), [JSON.stringify(st.params)])
  const [open, setOpen] = React.useState<any | null>(null)
  const facets = list.data?.facets as { actions: string[]; categories: string[] } | undefined

  const csv = useCsvExport()
  const exportCsv = () => csv.run('audit', 'entries', { q: st.q, category: st.filters.category, action: st.filters.action, from: dayStartIso(st.filters.from), to: dayEndIso(st.filters.to) })

  return (
    <Page title="Audit log" description="Who did what, and when. Nobody can change it, not even us." actions={<Button variant="outline" onClick={exportCsv} disabled={csv.exporting}><Download className="h-4 w-4" /> Download</Button>}>
      <Notice tone="neutral">No page or button in Pangat can change or remove a line here.</Notice>
      <Panel flush>
        <div className="px-4 pt-4 sm:px-5">
          <Toolbar onReset={st.reset} active={st.active}>
            <SearchBox value={st.q} onChange={st.setQ} placeholder="Search what, who or where" className="w-full sm:w-[320px]" />
            <FilterSelect label="Kind" value={st.filters.category} onChange={(v) => st.setFilter('category', v)} options={(facets?.categories ?? []).map((c) => ({ value: c, label: titleCase(c) }))} className="w-[170px]" />
            <FilterSelect label="Action" value={st.filters.action} onChange={(v) => st.setFilter('action', v)} options={(facets?.actions ?? []).map((c) => ({ value: c, label: titleCase(c) }))} className="w-[220px]" />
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
            emptyTitle="Nothing matches"
            columns={[
              { key: 'when', header: 'When', primary: true, cell: (r: any) => <div><p className="text-ink" title={dateTime(r.created_at)}>{ago(r.created_at)}</p><p className="text-sm text-ink-2">{dateTime(r.created_at)}</p></div> },
              { key: 'actor', header: 'Who', cell: (r: any) => <div><p>{r.actor_name ?? 'System'}</p><p className="text-sm text-ink-2">{r.actor_role ? titleCase(r.actor_role) : ''}</p></div> },
              { key: 'cat', header: 'Kind', cell: (r: any) => <Pill>{titleCase(r.category)}</Pill> },
              { key: 'sum', header: 'What', cell: (r: any) => <div className="max-w-[420px]"><p className="text-ink">{r.summary}</p><p className="tabular-nums text-sm text-ink-2">{r.action}</p></div> },
              { key: 'ent', header: 'About', hideOnMobile: true, cell: (r: any) => <span className="block max-w-[200px] truncate text-ink-2">{r.entity_label ?? '–'}</span> },
            ]}
          />
        </div>
        {list.data && <Pager page={list.data.page} limit={list.data.limit} total={list.data.total} onPage={st.setPage} />}
      </Panel>
      <Drawer open={open !== null} onClose={() => setOpen(null)} title={open ? titleCase(open.action) : ''} subtitle={open ? dateTime(open.created_at) : ''}>
        {open && (
          <div className="space-y-5">
            <p className="text-[15px] text-ink">{open.summary}</p>
            <KV cols={1} items={[
              { label: 'Who', value: `${open.actor_name ?? 'System'}${open.actor_email ? `, ${open.actor_email}` : ''}` },
              { label: 'Role', value: open.actor_role ? titleCase(open.actor_role) : '–' },
              { label: 'About', value: open.organization_id ? <button className="text-leaf hover:underline" onClick={() => navigate(`/super-admin/restaurants/${open.organization_id}`)}>{open.entity_label ?? open.entity_type}</button> : (open.entity_label ?? '–') },
              { label: 'Reason', value: open.reason },
              { label: 'Network address', value: open.ip },
              { label: 'Device', value: <span className="break-all text-sm">{open.user_agent ?? '–'}</span> },
            ]} />
            {open.changes && (
              <section>
                <h3 className="mb-2 text-sm font-semibold text-ink">Changes</h3>
                <pre className="max-h-[340px] overflow-auto rounded-2xl bg-surface-mid p-3 text-sm leading-relaxed text-ink">{JSON.stringify(open.changes, null, 2)}</pre>
              </section>
            )}
          </div>
        )}
      </Drawer>
    </Page>
  )
}

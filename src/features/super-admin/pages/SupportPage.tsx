/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { useNavigate } from 'react-router'
import { Lock, MessageSquare, Plus, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sa } from '../api'
import { useDebounced, useFetch, useListState, usePerms } from '../hooks'
import { ago, dateTime, num, titleCase } from '../format'
import { DataTable, Drawer, Field, FilterSelect, Modal, Notice, Page, Pager, Panel, Pill, SearchBox, SelectInput, Skeleton, Spinner, Stat, StatusPill, TextArea, TextInput, Toolbar, useAction } from '../ui/kit'
import { useSupportMeta } from '../shared'

export function SupportPage() {
  const { can } = usePerms()
  const st = useListState({ status: '', priority: '', category: '', assignee: '', open: '' }, { sort: 'created', order: 'desc' })
  const list = useFetch(() => sa.tickets(st.params), [JSON.stringify(st.params)])
  const meta = useSupportMeta()
  const [open, setOpen] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)
  const s = list.data?.summary
  return (
    <Page title="Support" description="Help requests from restaurants, most urgent first." actions={can('support.manage') && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Add a request</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Open" value={num(s?.open)} tone="sky" loading={!s} onClick={() => st.setFilter('status', 'OPEN')} />
        <Stat label="In progress" value={num(s?.in_progress)} tone="violet" loading={!s} onClick={() => st.setFilter('status', 'IN_PROGRESS')} />
        <Stat label="Urgent or high" value={num(s?.high_priority)} tone="rose" loading={!s} hint={`${num(s?.unassigned)} with nobody`} />
        <Stat label="Bugs and complaints" value={num(Number(s?.open_bugs ?? 0) + Number(s?.open_complaints ?? 0))} tone="amber" loading={!s} hint="Still open" onClick={() => st.setFilter('category', 'BUG')} />
        <Stat label="Usual time to fix" value={s?.avg_resolution_hours != null ? `${s.avg_resolution_hours}h` : '–'} loading={!s} hint={`${num(s?.resolved)} resolved`} />
      </div>
      <Panel flush>
        <div className="px-4 pt-4 sm:px-5">
          <Toolbar onReset={st.reset} active={st.active}>
            <SearchBox value={st.q} onChange={st.setQ} placeholder="Search request or restaurant" className="w-full sm:w-[300px]" />
            <FilterSelect label="Status" value={st.filters.status} onChange={(v) => st.setFilter('status', v)} options={(meta.data?.statuses ?? []).map((x) => ({ value: x, label: titleCase(x) }))} className="w-[150px]" />
            <FilterSelect label="Priority" value={st.filters.priority} onChange={(v) => st.setFilter('priority', v)} options={(meta.data?.priorities ?? []).map((x) => ({ value: x, label: titleCase(x) }))} className="w-[140px]" />
            <FilterSelect label="Kind" value={st.filters.category} onChange={(v) => st.setFilter('category', v)} options={(meta.data?.categories ?? []).map((x) => ({ value: x, label: titleCase(x) }))} className="w-[160px]" />
            <FilterSelect label="Given to" value={st.filters.assignee} onChange={(v) => st.setFilter('assignee', v)} options={[{ value: 'unassigned', label: 'Nobody' }, ...(meta.data?.assignees ?? []).map((a) => ({ value: a.id, label: a.name }))]} className="w-[170px]" />
          </Toolbar>
        </div>
        <div className="mt-3">
          <DataTable rows={list.data?.items} loading={list.loading} error={list.error} onRetry={list.reload} rowKey={(t: any) => t.id} onRowClick={(t: any) => setOpen(t.id)} sort={st.sort} order={st.order} onSort={st.toggleSort} emptyTitle={st.active ? 'No request matches' : 'No help requests yet'} emptyHint="Restaurants ask from Help in their console."
            columns={[
              { key: 's', header: 'Request', primary: true, cell: (t: any) => <div className="min-w-0"><p className="font-medium text-ink"><span className="mr-1.5 tabular-nums text-sm text-ink-2">SUP-{t.number}</span>{t.subject}</p><p className="text-sm text-ink-2">{t.organization_name ?? 'No restaurant'}, {t.reporter_name ?? '–'}</p></div> },
              { key: 'c', header: 'Kind', cell: (t: any) => <Pill>{titleCase(t.category)}</Pill> },
              { key: 'p', header: 'Priority', sortKey: 'priority', cell: (t: any) => <StatusPill status={t.priority} /> },
              { key: 'st', header: 'Status', cell: (t: any) => <StatusPill status={t.status} /> },
              { key: 'a', header: 'Given to', cell: (t: any) => t.assignee_name ?? <span className="text-ink-2">Nobody</span> },
              { key: 'u', header: 'Updated', sortKey: 'updated', cell: (t: any) => <span className="text-ink-2">{ago(t.updated_at)}</span> },
            ]} />
        </div>
        {list.data && <Pager page={list.data.page} limit={list.data.limit} total={list.data.total} onPage={st.setPage} />}
      </Panel>
      <TicketDrawer key={open ?? ''} id={open} meta={meta.data} canManage={can('support.manage')} onClose={() => setOpen(null)} onChanged={list.reload} />
      {creating && <CreateTicket meta={meta.data} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); list.reload() }} />}
    </Page>
  )
}

function TicketDrawer({ id, meta, canManage, onClose, onChanged }: { id: string | null; meta: any; canManage: boolean; onClose: () => void; onChanged: () => void }) {
  const navigate = useNavigate()
  const t = useFetch(() => sa.ticket(id!), [id], { enabled: id !== null })
  const [kind, setKind] = React.useState<'REPLY' | 'NOTE'>('REPLY')
  const [text, setText] = React.useState('')
  const [resolution, setResolution] = React.useState('')
  const { busy, run } = useAction()
  const tk = t.data?.ticket
  const after = () => { t.reload(); onChanged() }
  const update = async (patch: Record<string, unknown>, ok: string) => { if (await run(() => sa.updateTicket(id!, patch), ok)) after() }
  const closed = tk && ['RESOLVED', 'CLOSED'].includes(tk.status)
  return (
    <Drawer open={id !== null} onClose={onClose} width="max-w-2xl" title={tk ? <span><span className="mr-2 tabular-nums text-sm text-ink-2">SUP-{tk.number}</span>{tk.subject}</span> : 'Request'} subtitle={tk && <span>{tk.organization_name ? <button className="text-leaf hover:underline" onClick={() => navigate(`/super-admin/restaurants/${tk.organization_id}`)}>{tk.organization_name}</button> : 'No restaurant'}, opened {ago(tk.created_at)} by {tk.reporter_name ?? 'unknown'}</span>}>
      {!tk ? <Skeleton className="h-48" /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5"><StatusPill status={tk.status} /><StatusPill status={tk.priority} /><Pill>{titleCase(tk.category)}</Pill>{tk.source === 'ADMIN' && <Pill tone="violet">Logged by staff</Pill>}</div>
          {canManage && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Status"><SelectInput value={tk.status} disabled={busy} onChange={(v) => v !== tk.status && update({ status: v }, 'Status updated')} options={(meta?.statuses ?? []).filter((s: string) => closed || !['RESOLVED', 'CLOSED'].includes(s)).map((s: string) => ({ value: s, label: titleCase(s) }))} /></Field>
              <Field label="Priority"><SelectInput value={tk.priority} disabled={busy} onChange={(v) => update({ priority: v }, 'Priority updated')} options={(meta?.priorities ?? []).map((p: string) => ({ value: p, label: titleCase(p) }))} /></Field>
              <Field label="Given to"><SelectInput value={tk.assignee_id ?? ''} disabled={busy} onChange={(v) => update({ assigneeId: v || null }, 'Assignment updated')} options={[{ value: '', label: 'Nobody' }, ...(meta?.assignees ?? []).map((a: any) => ({ value: a.id, label: a.name }))]} /></Field>
            </div>
          )}
          {canManage && !closed && (
            <ResolveBox ticketStatus={tk.status} resolution={resolution} setResolution={setResolution} busy={busy} onResolve={(status) => update({ status, resolution: resolution || tk.resolution }, 'Ticket resolved')} />
          )}
          {tk.resolution && <Notice tone="good" title="What fixed it">{tk.resolution}</Notice>}
          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">Messages</h3>
            <ol className="space-y-2.5">
              {t.data!.events.map((e: any) => (
                <li key={e.id} className={`rounded-2xl border p-3 text-sm ${e.internal ? 'border-haldi bg-haldi-soft' : 'border-line'}`}>
                  <p className="mb-1 flex flex-wrap items-center gap-1.5 text-sm text-ink-2">
                    {e.internal && <Lock className="h-3 w-3 text-haldi-ink" aria-label="Private note" />}
                    <b className="text-ink">{e.author_name ?? 'System'}</b>, {e.author_kind === 'MERCHANT' ? 'restaurant' : titleCase(e.type)}, <time title={dateTime(e.created_at)}>{ago(e.created_at)}</time>
                    {e.internal && e.type === 'NOTE' && <span className="text-haldi-ink">private note</span>}
                  </p>
                  <p className="whitespace-pre-wrap text-ink">{e.body}</p>
                </li>
              ))}
            </ol>
          </section>
          {canManage && tk.status !== 'CLOSED' && (
            <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => sa.ticketEvent(id!, kind, text), kind === 'NOTE' ? 'Note saved' : 'Reply sent')) { setText(''); after() } }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-2xl bg-surface-mid p-0.5 text-sm">
                  {(['REPLY', 'NOTE'] as const).map((k) => <button type="button" key={k} onClick={() => setKind(k)} className={`rounded-[10px] px-3 py-1 font-medium ${kind === k ? 'bg-surface-mid' : 'text-ink-2'}`}>{k === 'REPLY' ? 'Reply to restaurant' : 'Internal note'}</button>)}
                </div>
                <span className="text-sm text-ink-2">{kind === 'REPLY' ? 'Visible to the restaurant' : 'Team only'}</span>
              </div>
              <TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'REPLY' ? '' : 'Only the Pangat team sees this'} maxLength={5000} />
              <div className="flex justify-end"><Button type="submit" size="sm" disabled={busy || !text.trim()}>{busy ? <Spinner /> : kind === 'REPLY' ? <Send className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />} {kind === 'REPLY' ? 'Send reply' : 'Save note'}</Button></div>
            </form>
          )}
        </div>
      )}
    </Drawer>
  )
}

function ResolveBox({ resolution, setResolution, busy, onResolve }: { ticketStatus: string; resolution: string; setResolution: (v: string) => void; busy: boolean; onResolve: (s: 'RESOLVED' | 'CLOSED') => void }) {
  return (
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <Field label="What fixed it" hint="Needed to close it. The restaurant sees this."><TextArea value={resolution} onChange={(e) => setResolution(e.target.value)} className="min-h-[64px]"  maxLength={3000} /></Field>
      <div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={busy || resolution.trim().length < 3} onClick={() => onResolve('CLOSED')}>Close</Button><Button size="sm" disabled={busy || resolution.trim().length < 3} onClick={() => onResolve('RESOLVED')}>{busy && <Spinner />} Mark resolved</Button></div>
    </div>
  )
}

function CreateTicket({ meta, onClose, onCreated }: { meta: any; onClose: () => void; onCreated: () => void }) {
  const [q, setQ] = React.useState('')
  const dq = useDebounced(q, 250)
  const orgs = useFetch(() => sa.restaurants({ q: dq, limit: 8 }), [dq])
  const [org, setOrg] = React.useState<{ id: string; name: string } | null>(null)
  const [f, setF] = React.useState({ category: 'SUPPORT', priority: 'MEDIUM', subject: '', description: '', reporterName: '' })
  const { busy, run } = useAction()
  return (
    <Modal open onClose={onClose} title="Add a request" description="For one that came by phone, WhatsApp or email." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Not now</Button><Button disabled={busy || f.subject.trim().length < 3 || f.description.trim().length < 3} onClick={async () => { if (await run(() => sa.createTicket({ ...f, organizationId: org?.id, reporterName: f.reporterName || undefined }), 'Ticket created')) onCreated() }}>{busy && <Spinner />} Add request</Button></>}>
      <div className="space-y-4">
        <Field label="Restaurant">
          {org ? <div className="flex items-center justify-between rounded-2xl border border-line px-3 py-2 text-sm"><span>{org.name}</span><button type="button" onClick={() => setOrg(null)} className="text-sm text-ink-2 hover:underline">Change</button></div> : (
            <div className="space-y-1.5"><SearchBox value={q} onChange={setQ} placeholder="Find a restaurant (optional)" />
              <ul className="max-h-36 overflow-y-auto">{(orgs.data?.items ?? []).map((o: any) => <li key={o.id}><button type="button" onClick={() => setOrg({ id: o.id, name: o.name })} className="w-full rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-surface-high">{o.name}<span className="ml-2 text-sm text-ink-2">{o.owner_email}</span></button></li>)}</ul></div>
          )}
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Kind"><SelectInput value={f.category} onChange={(v) => setF({ ...f, category: v })} options={(meta?.categories ?? ['SUPPORT']).map((c: string) => ({ value: c, label: titleCase(c) }))} /></Field>
          <Field label="Priority"><SelectInput value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={(meta?.priorities ?? ['MEDIUM']).map((c: string) => ({ value: c, label: titleCase(c) }))} /></Field>
          <Field label="Who asked"><TextInput value={f.reporterName} onChange={(e) => setF({ ...f, reporterName: e.target.value })} placeholder="Name (optional)" /></Field>
        </div>
        <Field label="What is wrong"><TextInput value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={200} /></Field>
        <Field label="Details"><TextArea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={5000} className="min-h-[120px]" /></Field>
      </div>
    </Modal>
  )
}

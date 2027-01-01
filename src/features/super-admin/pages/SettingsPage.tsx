import * as React from 'react'
import { KeyRound, Lock, Mail, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import { errMsg } from '@/lib/api'
import { sa, type Row } from '../api'
import { useFetch, usePerms } from '../hooks'
import { dateTime } from '../format'
import { ConfirmDialog, ErrorState, Notice, Page, Panel, Pill, Portal, Skeleton, Spinner, TextArea, TextInput, useAction } from '../ui/kit'
import { FEATURE_LABEL } from '../shared'

const toLocal = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')

export function SettingsPage() {
  const { can } = usePerms()
  const s = useFetch(() => sa.settings(), [])
  const [group, setGroup] = React.useState('branding')
  const flags = useFetch(() => sa.flags(), [], { enabled: group === 'features' })
  const [draft, setDraft] = React.useState<Record<string, unknown>>({})
  const [saving, setSaving] = React.useState(false)
  const [confirm, setConfirm] = React.useState(false)
  const editable = can('settings.manage')

  if (s.error && !s.data) return <Page title="Settings"><Panel><ErrorState message={s.error} onRetry={s.reload} /></Panel></Page>
  const groups = [...(s.data?.groups ?? []), { id: 'features', label: 'Features', description: 'Switches for every restaurant' }]
  const current = groups.find((g) => g.id === group)
  const fields = (s.data?.settings ?? []).filter((x) => x.group === group)
  const dirtyKeys = Object.keys(draft)
  const maintenanceTouched = dirtyKeys.some((k) => k === 'operations.maintenanceEnabled')

  const save = async () => {
    setSaving(true)
    try {
      const next = await sa.saveSettings(draft)
      s.setData(next)
      setDraft({})
      toast.success('Settings saved')
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setSaving(false)
    }
  }
  const val = (f: Row) => (f.key in draft ? draft[f.key] : f.value)

  return (
    <Page title="Settings" description="These change Pangat for every restaurant.">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Settings sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {groups.map((g) => (
            <button key={g.id} onClick={() => setGroup(g.id)} className={`shrink-0 whitespace-nowrap rounded-2xl px-3 py-2 text-left text-sm font-medium transition-colors ${group === g.id ? 'bg-mist text-leaf' : 'text-ink-2 hover:bg-surface-high hover:text-ink'}`}>
              {g.label}
              {g.id === 'operations' && (s.data?.settings.find((x) => x.key === 'operations.maintenanceEnabled')?.value as boolean) && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-haldi" />}
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {!editable && <Notice tone="neutral">Your role can see settings but not change them.</Notice>}
          {!s.data ? <Skeleton className="h-80 w-full" /> : group === 'features' ? (
            <FeatureFlags flags={flags.data} editable={editable} reload={flags.reload} />
          ) : (
            <Panel title={current?.label} description={current?.description}>
              {group === 'operations' && (
                <div className="mb-5">
                  {val(s.data.settings.find((x) => x.key === 'operations.maintenanceEnabled')!) ? <Notice tone="warn" title="Pangat is closed for maintenance">No restaurant can work and no guest can order. The Pangat team can still sign in.</Notice> : <Notice tone="neutral">Pangat is open. Closing it stops every restaurant and every guest at once.</Notice>}
                </div>
              )}
              {group === 'email' && editable && <TestEmail unsaved={dirtyKeys.some((k) => k.startsWith('email.'))} />}
              <div className="divide-y divide-line">
                {fields.map((f) => (
                  <div key={f.key} className="grid grid-cols-1 gap-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_minmax(0,320px)] md:items-start md:gap-6">
                    <div>
                      <p className="flex items-center gap-2 text-sm font-medium text-ink">{f.label}{f.secret && <Pill tone="violet"><Lock className="mr-1 h-3 w-3" />Stored locked</Pill>}</p>
                      {f.help && <p className="mt-0.5 text-sm text-ink-2">{f.help}</p>}
                      {f.warning && !(f.key in draft) && <p role="status" className="mt-1 text-sm font-medium text-haldi-ink">{f.warning}</p>}
                      {f.updatedAt && f.isSet && <p className="mt-0.5 text-sm text-ink-2">Changed {dateTime(f.updatedAt)} by {f.updatedBy}</p>}
                    </div>
                    <div>
                      {f.type === 'boolean' ? (
                        <Switch checked={Boolean(val(f))} disabled={!editable} aria-label={f.label} onCheckedChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />
                      ) : f.type === 'text' ? (
                        <TextArea disabled={!editable} value={(val(f) as string) ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} className="min-h-[72px]" />
                      ) : f.secret ? (
                        <div className="space-y-1.5">
                          <TextInput aria-label={f.label} type="password" autoComplete="new-password" disabled={!editable} placeholder={f.isSet ? `${f.hint} Saved. Type to replace it.` : 'Not set'} value={(draft[f.key] as string) ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                          {f.isSet && editable && <button type="button" onClick={() => setDraft((d) => ({ ...d, [f.key]: null }))} className="text-sm text-kokum hover:underline">Remove it</button>}
                          {f.key in draft && draft[f.key] === null && <p className="text-sm text-haldi-ink">It is removed when you save.</p>}
                        </div>
                      ) : f.type === 'datetime' ? (
                        <TextInput aria-label={f.label} type="datetime-local" disabled={!editable} value={toLocal((f.key in draft ? draft[f.key] : f.value) as string)} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value ? new Date(e.target.value).toISOString() : null }))} />
                      ) : (
                        <TextInput aria-label={f.label} type={f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : 'text'} min={f.min} max={f.max} disabled={!editable} value={(val(f) as string | number | null) ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>

      {dirtyKeys.length > 0 && <div aria-hidden className="h-24" />}
      {dirtyKeys.length > 0 && (
        <Portal><div className="sa-glass fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-line px-4 py-3 sm:bottom-5">
          <KeyRound className="hidden h-4 w-4 text-ink-2 sm:block" />
          <p className="min-w-0 flex-1 text-sm text-ink"><b>{dirtyKeys.length}</b> unsaved change{dirtyKeys.length === 1 ? '' : 's'}</p>
          <Button variant="ghost" size="sm" onClick={() => setDraft({})} disabled={saving}>Discard</Button>
          <Button size="sm" onClick={() => (maintenanceTouched ? setConfirm(true) : save())} disabled={saving || !editable}>{saving ? <Spinner /> : <Save className="h-4 w-4" />} Save changes</Button>
        </div></Portal>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Open or close Pangat?" description="Every restaurant feels this at once." confirmLabel="Save" tone="danger" onConfirm={save} />
    </Page>
  )
}

/** Guests cannot order while their code does not arrive, so the operator needs a way to see that email works, and why not. */
function TestEmail({ unsaved }: { unsaved: boolean }) {
  const [busy, setBusy] = React.useState(false)
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof sa.testEmail>> | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const send = async () => {
    setBusy(true)
    setResult(null)
    setError(null)
    try {
      setResult(await sa.testEmail())
    } catch (e) {
      setError(errMsg(e, 'The test could not be started. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" onClick={send} disabled={busy || unsaved} className="min-h-11">{busy ? <Spinner /> : <Mail className="h-4 w-4" />} Send me a test email</Button>
        <p className="min-w-0 flex-1 basis-56 text-sm text-ink-2">{unsaved ? 'Save your changes first. The test uses the saved settings.' : 'Guests need this to work: their order code comes by email.'}</p>
      </div>
      <div role="status">
        {result?.ok && <Notice tone="good" title="Test email sent"><span className="break-words">It went to {result.to} from {result.from}. If it is not there in a minute, look in the spam folder.</span></Notice>}
        {result && !result.ok && <Notice tone="bad" title="Emails are not going out"><span className="break-words">{result.fix ?? result.problem}</span>{result.fix && result.problem && <span className="mt-1 block break-words text-sm opacity-80">{result.problem}</span>}</Notice>}
        {error && <Notice tone="bad" title="Test not sent">{error}</Notice>}
      </div>
    </div>
  )
}

function FeatureFlags({ flags, editable, reload }: { flags: Row[] | null; editable: boolean; reload: () => void }) {
  const { run } = useAction()
  const [pending, setPending] = React.useState<null | { key: string; enabled: boolean }>(null)
  const label = FEATURE_LABEL
  return (
    <Panel title="Features" description="Off means off for every restaurant, whatever its plan. To change one restaurant, open it.">
      {!flags ? <Skeleton className="h-48" /> : (
        <ul className="divide-y divide-line">
          {flags.map((f) => (
            <li key={f.feature_key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0">
              <div className="min-w-[12rem] flex-1">
                <p className="text-sm font-medium text-ink">{label[f.feature_key] ?? f.feature_key} <span className="tabular-nums text-sm text-ink-2">{f.feature_key}</span></p>
                <p className="text-sm text-ink-2">{f.description}{f.overrides > 0 ? `, ${f.overrides} restaurant override${f.overrides === 1 ? '' : 's'}` : ''}</p>
              </div>
              {f.available === false && <Pill tone="neutral">Not built yet</Pill>}
              <Pill tone={f.enabled ? 'good' : 'bad'} dot>{f.enabled ? 'Available' : 'Disabled'}</Pill>
              <Switch checked={f.enabled} disabled={!editable} aria-label={`${f.feature_key} availability`} onCheckedChange={(v) => setPending({ key: f.feature_key, enabled: v })} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-ink-2">Advanced reports is not built yet. It cannot be added to a plan and customers never see it.</p>
      <ConfirmDialog open={pending !== null} onClose={() => setPending(null)} title={`${pending?.enabled ? 'Switch on' : 'Switch off'} ${pending ? label[pending.key] ?? pending.key : ''}`} description={pending?.enabled ? 'Restaurants whose plan has it can use it.' : 'It stops for every restaurant at once.'} confirmLabel={pending?.enabled ? 'Switch on' : 'Switch off'} tone={pending?.enabled ? 'default' : 'danger'} requireReason={!pending?.enabled}
        onConfirm={async (reason) => { await run(() => sa.setFlag(pending!.key, pending!.enabled, reason), 'Feature updated'); reload() }} />
    </Panel>
  )
}

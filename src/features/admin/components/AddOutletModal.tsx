// ─────────────────────────────────────────────────────────────────────────────
// AddOutletModal – add another branch under the current brand.
// Creates the outlet on the server (no local fake fallback): errors such as a taken slug or a plan limit are shown as-is.
// ─────────────────────────────────────────────────────────────────────────────

import { useOnChange } from '@/hooks/useOnChange'
import * as React from 'react'
import { Check, Loader2, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Banner } from '@/components/ui/status'
import { useAuthStore } from '@/stores/useAuthStore'
import { useAdminStore } from '@/stores/useAdminStore'
import { api, errMsg } from '@/lib/api'
import { toast } from '@/components/ui/toast'
import { useBilling } from '@/features/subscriptions/billing'

interface AddOutletModalProps {
  open: boolean
  onClose: () => void
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

const UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

type SlugState = 'idle' | 'checking' | 'free' | 'taken'

export function AddOutletModal({ open, onClose }: AddOutletModalProps) {
  const organization = useAuthStore((s) => s.organization)
  const current = useAuthStore((s) => s.currentOutlet)
  const addOutletToStore = useAuthStore((s) => s.addOutlet)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)

  const [name, setName] = React.useState('')
  const [area, setArea] = React.useState('')
  const [slug, setSlug] = React.useState('')
  const [slugTouched, setSlugTouched] = React.useState(false)
  const [upi, setUpi] = React.useState('')
  const [gst, setGst] = React.useState('5')
  const billing = useBilling()
  // Everything below comes from the API's entitlement decision, never from a plan name: -1 means unlimited
  const tableLimit = billing.entitlements?.limits.maxTablesPerOutlet ?? -1
  const maxTables = tableLimit === -1 ? 100 : Math.max(1, Math.min(100, tableLimit))
  const multiLocked = billing.isLocked('MULTI_OUTLET')
  const outletLimit = billing.entitlements?.limits.maxOutlets ?? -1
  const outletsFull = outletLimit !== -1 && billing.usage.outlets >= outletLimit
  const blockedReason = multiLocked
    ? 'Your plan has one outlet. Choose a bigger plan to add another.'
    : outletsFull
      ? `Your plan has ${outletLimit} outlet${outletLimit === 1 ? '' : 's'}, and you use ${billing.usage.outlets}. Choose a bigger plan to add another.`
      : null
  const [tables, setTables] = React.useState(12)
  const [slugState, setSlugState] = React.useState<SlugState>('idle')
  const [submitting, setSubmitting] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [tried, setTried] = React.useState(false)

  // Fresh form every time the dialog opens; GST starts from the outlet you are in
  useOnChange(`${open}|${current?.gstPercentage}|${maxTables}`, () => {
    if (!open) return
    setName(''); setArea(''); setSlug(''); setSlugTouched(false); setUpi(''); setTables(Math.min(12, maxTables))
    setGst(String(current?.gstPercentage ?? 5)); setSlugState('idle'); setServerError(null); setTried(false)
  })

  // The link follows the name until the owner types their own
  useOnChange(`${name}|${area}|${slugTouched}`, () => {
    if (!slugTouched) setSlug(slugify(`${name} ${area}`))
  })

  // Live "is this link free?" check
  const slugValid = !!slug && SLUG_RE.test(slug)
  useOnChange(slug, () => setSlugState(slugValid ? 'checking' : 'idle'))
  React.useEffect(() => {
    if (!slugValid) return
    let alive = true
    const t = window.setTimeout(() => {
      api.restaurants.get(slug).then(
        () => alive && setSlugState('taken'),
        () => alive && setSlugState('free')
      )
    }, 400)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [slug])

  const errors = {
    name: name.trim().length < 2 ? 'Give the outlet a name' : '',
    slug: !slug ? 'Write a web address' : !SLUG_RE.test(slug) ? 'Use small letters, numbers and hyphens only' : slugState === 'taken' ? 'Already used. Try another.' : '',
    upi: !upi.trim() ? 'Write the UPI ID for payments' : !UPI_RE.test(upi.trim()) ? 'Write it like name@bank' : '',
    gst: Number(gst) < 0 || Number(gst) > 28 || gst === '' ? 'Between 0 and 28' : '',
  }
  const valid = !errors.name && !errors.slug && !errors.upi && !errors.gst && slugState !== 'checking'
  const show = (k: keyof typeof errors) => (tried ? errors[k] : '')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!valid) return
    setSubmitting(true)
    setServerError(null)
    try {
      const created = await api.organizations.createOutlet({
        name: name.trim(),
        branchArea: area.trim() || undefined,
        slug,
        upiVpa: upi.trim(),
        gstPercentage: Number(gst),
        tableCount: tables,
        organizationId: organization?.id,
      })
      addOutletToStore(created)
      void fetchDashboardData(created.slug)
      toast.success(`${created.name} is ready. You are now managing it.`)
      onClose()
    } catch (err) {
      setServerError(errMsg(err, 'Could not create the outlet'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>Add an outlet</DialogTitle>
            <DialogDescription>It gets its own tables, QR codes, menu and kitchen screen.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {blockedReason && <Banner tone="care" title="Not in your plan">{blockedReason}</Banner>}
            {serverError && <Banner tone="stop" title="The outlet was not added">{serverError}</Banner>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="outlet-name" error={show('name')}>
                <Input id="outlet-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Tulsi Cafe" aria-invalid={!!show('name')} />
              </Field>
              <Field label="Area" optional htmlFor="outlet-area">
                <Input id="outlet-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="Baner, Pune" />
              </Field>
            </div>

            <Field
              label="Web address"
              htmlFor="outlet-slug"
              error={show('slug')}
              hint={<span className="flex items-center gap-1.5">
                {slugState === 'checking' ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking if it is free…</>
                  : slugState === 'free' ? <><Check className="h-4 w-4 text-leaf" /> Free to use. Guests see /r/{slug}</>
                  : slugState === 'taken' ? 'Already used. Try another.'
                  : 'The end of the link behind your table QR codes.'}
              </span>}
            >
              <Input id="outlet-slug" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(slugify(e.target.value)) }} autoCapitalize="none" spellCheck={false} placeholder="tulsi-baner" aria-invalid={!!show('slug') || slugState === 'taken'} />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label="UPI ID" htmlFor="outlet-upi" error={show('upi')} hint="Guests’ payments go here.">
                <Input id="outlet-upi" value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="outlet@bank" autoCapitalize="none" spellCheck={false} aria-invalid={!!show('upi')} />
              </Field>
              <Field label="GST rate (%)" htmlFor="outlet-gst" error={show('gst')}>
                <Input id="outlet-gst" value={gst} onChange={(e) => setGst(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" aria-invalid={!!show('gst')} />
              </Field>
            </div>

            <Field label="Tables" htmlFor="outlet-tables" hint={`${tables === 1 ? 'T01' : `T01 to T${String(tables).padStart(2, '0')}`}, each with its own QR code.${tableLimit === -1 ? '' : ` Your plan has up to ${tableLimit} in each outlet.`}`}>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" size="icon" aria-label="Fewer tables" onClick={() => setTables((t) => Math.max(1, t - 1))}><Minus className="h-5 w-5" /></Button>
                <Input
                  id="outlet-tables"
                  value={tables}
                  onChange={(e) => setTables(Math.max(1, Math.min(maxTables, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1)))}
                  inputMode="numeric"
                  className="w-20 text-center tabular-nums"
                />
                <Button type="button" variant="secondary" size="icon" aria-label="More tables" onClick={() => setTables((t) => Math.min(maxTables, t + 1))}><Plus className="h-5 w-5" /></Button>
              </div>
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Not now</Button>
            <Button type="submit" disabled={submitting || Boolean(blockedReason)}>{submitting && <Loader2 className="h-5 w-5 animate-spin" />} {submitting ? 'Adding…' : 'Add outlet'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

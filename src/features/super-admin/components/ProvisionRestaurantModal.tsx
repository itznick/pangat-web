import * as React from 'react'
import { useOnChange } from '@/hooks/useOnChange'
import { useModal } from "@/hooks/useModal"
import { createPortal } from 'react-dom'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { LimitOverrideDialog, isLimitRefusal, useCanOverrideLimits } from '@/components/console/LimitOverrideDialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { ChoiceMark, choiceRow } from '@/components/ui/choice'
import { CloseButton } from '@/components/ui/close-button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Stepper } from '@/components/ui/stepper'
import { Banner, ToneShape } from '@/components/ui/status'
import type { Lead, ProvisionPayload, ProvisionResult } from '@/types/domain'
import { ArrowRight, Check, Copy, Dices, ExternalLink, Loader2, Send } from 'lucide-react'

interface ProvisionRestaurantModalProps {
  isOpen: boolean
  onClose: () => void
  initialLead?: Lead | null
  onSuccess?: () => void
}

type Preset = 'pune_cafe' | 'south_indian' | 'blank'

const STEPS = [
  { title: 'Who is the owner?', hint: 'They can do everything, and they get the sign-in.' },
  { title: 'Where do they serve?', hint: 'Guests see this name when they scan.' },
  { title: 'How many tables?', hint: 'Each one gets its own QR code.' },
  { title: 'Start with a menu', hint: 'They can change any dish or price later.' },
  { title: 'Is this right?', hint: 'Nothing is made until you press the button.' },
] as const

const PRESETS: { key: Preset; title: string; desc: string }[] = [
  { key: 'pune_cafe', title: 'Pune café', desc: 'Misal, poha, bun maska, chai' },
  { key: 'south_indian', title: 'South Indian', desc: 'Dosa, idli, uttapam, filter coffee' },
  { key: 'blank', title: 'Empty', desc: 'They add dishes themselves' },
]

const slugify = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const randomPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint32Array(10))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('') + '@7'
}

type ProvisionForm = {
  brandName: string; ownerFullName: string; mobileNumber: string; email: string; password: string; outletName: string; slug: string
  branchArea: string; upiVpa: string; gstin: string; gstPercentage: number; indoor: number; outdoor: number; menuPreset: Preset
}

/** A fresh form, prefilled from a lead when the flow is started from one. The UPI ID is never prefilled: the owner supplies and confirms their own. */
function buildForm(lead?: Lead | null): ProvisionForm {
  const base: ProvisionForm = {
    brandName: '', ownerFullName: '', mobileNumber: '', email: '', password: '', outletName: '', slug: '',
    branchArea: '', upiVpa: '', gstin: '', gstPercentage: 5, indoor: 12, outdoor: 4, menuPreset: 'pune_cafe',
  }
  if (!lead) return base
  const brand = lead.restaurantName || ''
  const n = parseInt(lead.tableCount?.match(/\d+/)?.[0] || '', 10)
  return {
    ...base,
    brandName: brand,
    ownerFullName: lead.name || '',
    mobileNumber: lead.phone || '',
    outletName: brand,
    branchArea: lead.city || '',
    slug: slugify(brand),
    indoor: Number.isFinite(n) ? Math.max(4, Math.min(30, n)) : 12,
  }
}

/** Every time the flow opens (or is started for a different lead) it starts from a clean slate: a new key remounts the form. */
export function ProvisionRestaurantModal(props: ProvisionRestaurantModalProps) {
  const [session, setSession] = React.useState(0)
  useOnChange(props.isOpen, (open) => { if (open) setSession((n) => n + 1) })
  return <ProvisionRestaurantModalInner key={`${session}|${props.initialLead?.id ?? ''}`} {...props} />
}

function ProvisionRestaurantModalInner({ isOpen, onClose, initialLead, onSuccess }: ProvisionRestaurantModalProps) {
  const [step, setStep] = React.useState(0)
  const [touched, setTouched] = React.useState<Record<string, boolean>>({})
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  // The trial plan's table limit stopped the request: an authorised administrator may make an audited exception (the API re-checks everything)
  const canOverride = useCanOverrideLimits()
  const [limitRefused, setLimitRefused] = React.useState<{ limit?: number; requested?: number } | null>(null)
  const [overrideOpen, setOverrideOpen] = React.useState(false)
  const [result, setResult] = React.useState<ProvisionResult | null>(null)
  const [copied, setCopied] = React.useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = React.useState(false)

  const [f, setF] = React.useState(() => buildForm(initialLead))
  const slugEdited = React.useRef(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const dirty = Boolean(f.brandName || f.ownerFullName || f.email || f.outletName)

  const onBrand = (v: string) => {
    setF((p) => {
      const s = slugEdited.current ? p.slug : slugify(v)
      return {
        ...p,
        brandName: v,
        slug: s,
        outletName: p.outletName && p.outletName !== p.brandName ? p.outletName : v,
      }
    })
  }

  // Per-step validation
  const errors = React.useMemo(() => {
    const e: Record<string, string> = {}
    if (f.brandName.trim().length < 2) e.brandName = 'Write the name of the restaurant'
    if (f.ownerFullName.trim().length < 2) e.ownerFullName = 'Write the owner’s name'
    if (f.mobileNumber.replace(/\D/g, '').length < 10) e.mobileNumber = 'Write a 10-digit phone number'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'Write an email like asha@example.com'
    if (f.password && f.password.length < 10) e.password = 'Use at least 10 characters, or leave it empty'
    if (f.outletName.trim().length < 2) e.outletName = 'Write the name guests will see'
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug) || f.slug.length < 3) e.slug = 'Use at least 3 small letters, numbers or dashes'
    if (f.upiVpa.trim() && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(f.upiVpa.trim())) e.upiVpa = 'Write it like name@bank, or leave it empty'
    if (f.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(f.gstin.trim().toUpperCase())) e.gstin = 'A GSTIN has 15 letters and numbers'
    if (f.gstPercentage < 0 || f.gstPercentage > 28) e.gstPercentage = 'Between 0 and 28'
    return e
  }, [f])

  const stepFields: string[][] = [
    ['brandName', 'ownerFullName', 'mobileNumber', 'email', 'password'],
    ['outletName', 'slug', 'upiVpa', 'gstin', 'gstPercentage'],
    [],
    [],
    [],
  ]
  const stepValid = (i: number) => stepFields[i].every((k) => !errors[k])
  const show = (k: string) => (touched[k] || touched.__all ? errors[k] : undefined)
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }))

  const goTo = (i: number) => {
    // can only jump forward to steps whose predecessors are valid
    for (let s = 0; s < i; s++) {
      if (!stepValid(s)) {
        setTouched((t) => ({ ...t, __all: true }))
        setStep(s)
        return
      }
    }
    setStep(i)
  }
  const next = () => {
    if (!stepValid(step)) {
      setTouched((t) => ({ ...t, __all: true }))
      return
    }
    goTo(Math.min(step + 1, STEPS.length - 1))
  }

  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 1800)
  }

  const submit = async (limitOverrideReason?: string) => {
    setSubmitting(true)
    setError(null)
    setLimitRefused(null)
    const payload: ProvisionPayload = {
      brandName: f.brandName.trim(),
      ownerFullName: f.ownerFullName.trim(),
      email: f.email.trim().toLowerCase(),
      mobileNumber: f.mobileNumber.trim(),
      password: f.password.trim() || undefined,
      outletName: f.outletName.trim(),
      slug: f.slug.trim().toLowerCase(),
      branchArea: f.branchArea.trim() || undefined,
      upiVpa: f.upiVpa.trim(),
      gstin: f.gstin.trim().toUpperCase() || undefined,
      gstPercentage: Number.isFinite(Number(f.gstPercentage)) ? Number(f.gstPercentage) : 5,
      indoorTableCount: Number(f.indoor) || 12,
      outdoorTableCount: Number(f.outdoor) || 0,
      menuPreset: f.menuPreset,
      leadId: initialLead?.id,
      ...(limitOverrideReason ? { limitOverrideReason } : {}),
    }
    try {
      const res = await api.admin.provision(payload)
      setResult(res)
      onSuccess?.()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'The restaurant was not added. Check the web address and email, then try again.')
      if (isLimitRefusal(err, 'tables')) {
        setLimitRefused(err.details as { limit?: number; requested?: number })
        setStep(STEPS.length - 1)
        return
      }
      // Most failures are a taken slug/email — send the operator to the relevant step
      if (/slug|url|outlet/i.test(String(err))) setStep(1)
      else if (/email|owner/i.test(String(err))) setStep(0)
    } finally {
      setSubmitting(false)
    }
  }

  const requestClose = () => {
    if (submitting) return
    if (!result && dirty) setConfirmDiscard(true)
    else onClose()
  }
  const modalRef = useModal(isOpen && !confirmDiscard, requestClose)

  if (!isOpen) return null

  const welcome = result
    ? `Namaste ${result.ownerCredentials.name}! ${result.outlet.name} is ready on Pangat.\n\nSign in: ${window.location.origin}/login\nEmail: ${result.ownerCredentials.email}\n${result.ownerCredentials.temporaryPassword ? `Starting password: ${result.ownerCredentials.temporaryPassword}` : 'We emailed you a link to choose a password.'}\n\nYour tables and menu are ready.`
    : ''
  const waNumber = f.mobileNumber.replace(/\D/g, '')
  const waHref = `https://wa.me/${waNumber.length === 10 ? '91' + waNumber : waNumber}?text=${encodeURIComponent(welcome)}`

  const text = (k: 'brandName' | 'ownerFullName' | 'mobileNumber' | 'email' | 'outletName' | 'slug' | 'branchArea' | 'upiVpa' | 'gstin' | 'password', onText: (v: string) => void = (v) => set(k, v)) => ({
    id: `new-${k}`,
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onText(e.target.value),
    onBlur: blur(k),
    'aria-invalid': show(k) ? true : undefined,
  })
  const last = step === STEPS.length - 1
  const tableRange = (prefix: string, n: number) => (n === 0 ? 'None' : n === 1 ? `${prefix}01` : `${prefix}01 to ${prefix}${String(n).padStart(2, '0')}`)

  return createPortal(
    <div ref={modalRef} role="dialog" aria-modal="true" aria-label="Add a restaurant" className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-2 text-ink animate-in fade-in-0 sm:items-center sm:p-4">
      <div className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-[28px] bg-surface-low shadow-[var(--float)] sm:max-w-[560px]">
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {result ? (
            <Success result={result} welcome={welcome} waHref={waHref} copied={copied} copy={copy} onClose={onClose} />
          ) : (
            <form
              id="add-restaurant"
              key={step}
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                if (last) void submit()
                else next()
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-heading text-2xl font-semibold leading-[30px]">{STEPS[step].title}</h2>
                  <p className="mt-1 text-[15px] leading-[22px] text-ink-2">{STEPS[step].hint}</p>
                  {initialLead && step === 0 && <p className="text-[15px] leading-[22px] text-ink-2">From the demo request of {initialLead.restaurantName}.</p>}
                </div>
                <CloseButton onClick={requestClose} className="-mr-2 -mt-1" />
              </div>
              <div role="progressbar" aria-label={`Step ${step + 1} of ${STEPS.length}`} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} className="mt-4 flex gap-1.5">
                {STEPS.map((s, i) => <span key={s.title} className={cn('h-1.5 flex-1 rounded-full', i <= step ? 'bg-leaf' : 'bg-surface-high')} />)}
              </div>

              <div className="mt-5 space-y-4">
                {step === 0 && (
                  <>
                    <Field label="Restaurant name" htmlFor="new-brandName" error={show('brandName')}><Input autoFocus {...text('brandName', onBrand)} placeholder="Tulsi Cafe" /></Field>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label="Owner’s name" htmlFor="new-ownerFullName" error={show('ownerFullName')}><Input {...text('ownerFullName')} autoComplete="off" /></Field>
                      <Field label="Phone" htmlFor="new-mobileNumber" error={show('mobileNumber')}><Input {...text('mobileNumber')} inputMode="tel" autoComplete="off" /></Field>
                    </div>
                    <Field label="Email" htmlFor="new-email" error={show('email')} hint="They sign in with this."><Input {...text('email')} type="email" autoComplete="off" /></Field>
                    <Field label="Starting password" optional htmlFor="new-password" error={show('password')} hint="Leave it empty and they choose their own by email.">
                      <div className="relative">
                        <Input {...text('password')} autoComplete="new-password" className="pr-12" />
                        <button type="button" onClick={() => set('password', randomPassword())} aria-label="Make a password" title="Make a password" className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:text-ink"><Dices className="h-5 w-5" /></button>
                      </div>
                    </Field>
                  </>
                )}

                {step === 1 && (
                  <>
                    <Field label="Outlet name" htmlFor="new-outletName" error={show('outletName')}><Input autoFocus {...text('outletName')} /></Field>
                    <Field label="Area" optional htmlFor="new-branchArea"><Input {...text('branchArea')} placeholder="Kothrud" /></Field>
                    <Field label="Web address" htmlFor="new-slug" error={show('slug')} hint={<>Guests see /r/{f.slug || 'tulsi-cafe'}. It cannot be changed later.</>}>
                      <Input {...text('slug')} onChange={(e) => { slugEdited.current = true; set('slug', slugify(e.target.value)) }} autoCapitalize="none" placeholder="tulsi-cafe" />
                    </Field>
                    <Field label="UPI ID" optional htmlFor="new-upiVpa" error={show('upiVpa')} hint="Guests pay this directly. The owner must confirm it in Settings first."><Input {...text('upiVpa')} autoCapitalize="none" placeholder="name@bank" /></Field>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
                      <Field label="GSTIN" optional htmlFor="new-gstin" error={show('gstin')}><Input {...text('gstin', (v) => set('gstin', v.toUpperCase()))} maxLength={15} autoCapitalize="characters" /></Field>
                      <Field label="GST rate (%)" htmlFor="new-gst" error={show('gstPercentage')}><Input id="new-gst" type="number" min={0} max={28} value={f.gstPercentage} onChange={(e) => set('gstPercentage', Number(e.target.value))} onBlur={blur('gstPercentage')} aria-invalid={show('gstPercentage') ? true : undefined} /></Field>
                    </div>
                  </>
                )}

                {step === 2 && (
                  <div className="space-y-3">
                    <Counter label="Indoor" range={tableRange('T', f.indoor)} value={f.indoor} min={1} max={40} onChange={(v) => set('indoor', v)} />
                    <Counter label="Outdoor" range={tableRange('OD', f.outdoor)} value={f.outdoor} min={0} max={20} onChange={(v) => set('outdoor', v)} />
                  </div>
                )}

                {step === 3 && (
                  <div role="radiogroup" aria-label="Starting menu" className="space-y-2">
                    {PRESETS.map((p) => {
                      const on = f.menuPreset === p.key
                      return (
                        <button key={p.key} type="button" role="radio" aria-checked={on} onClick={() => set('menuPreset', p.key)} className={choiceRow(on)}>
                          <ChoiceMark on={on} />
                          <span className="min-w-0"><b className="block text-base font-semibold">{p.title}</b><span className="block text-sm">{p.desc}</span></span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {last && (
                  <dl className="divide-y divide-line">
                    {([
                      ['Restaurant', f.brandName, 0],
                      ['Owner', `${f.ownerFullName}, ${f.mobileNumber}`, 0],
                      ['Email', f.email, 0],
                      ['Password', f.password ? 'The one you wrote' : 'They choose it by email', 0],
                      ['Outlet', f.branchArea ? `${f.outletName}, ${f.branchArea}` : f.outletName, 1],
                      ['Web address', `/r/${f.slug}`, 1],
                      ['UPI ID', f.upiVpa || 'Not set. The owner adds it.', 1],
                      ['GST', `${f.gstPercentage}%${f.gstin ? `, ${f.gstin}` : ''}`, 1],
                      ['Tables', `${f.indoor} indoor, ${f.outdoor} outdoor`, 2],
                      ['Menu', PRESETS.find((p) => p.key === f.menuPreset)?.title ?? '', 3],
                    ] as [string, string, number][]).map(([k, v, to]) => (
                      <div key={k} className="flex min-h-12 items-center gap-3">
                        <dt className="w-28 shrink-0 text-[15px] text-ink-2">{k}</dt>
                        <dd className="min-w-0 flex-1 break-words text-[15px] font-semibold">{v}</dd>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setStep(to)} aria-label={`Change ${k.toLowerCase()}`}>Change</Button>
                      </div>
                    ))}
                  </dl>
                )}

                {error && (
                  <div role="alert">
                    <Banner tone="stop" actions={limitRefused && canOverride && <Button type="button" variant="outline" size="sm" onClick={() => setOverrideOpen(true)} data-testid="override-open">Allow it anyway</Button>}>{error}</Banner>
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {!result && (
          <footer className="flex items-center justify-between gap-3 px-6 pb-6 pt-2">
            <Button type="button" variant="ghost" onClick={() => (step === 0 ? requestClose() : setStep(step - 1))} disabled={submitting}>{step === 0 ? 'Not now' : 'Back'}</Button>
            <Button type="submit" form="add-restaurant" size="lg" disabled={submitting}>
              {submitting ? <><Loader2 className="h-5 w-5 animate-spin" /> Adding…</> : last ? 'Add restaurant' : <>Next <ArrowRight className="h-5 w-5" /></>}
            </Button>
          </footer>
        )}
      </div>

      <LimitOverrideDialog
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        what={`${Number(f.indoor || 0) + Number(f.outdoor || 0) || '?'} tables is more than the free trial holds (${limitRefused?.limit ?? '?'} in each outlet).`}
        onConfirm={async (reason) => {
          setOverrideOpen(false)
          await submit(reason)
        }}
      />

      <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Throw this away?</DialogTitle>
            <DialogDescription>The restaurant is not added yet. What you wrote will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmDiscard(false)}>Keep writing</Button>
            <Button type="button" variant="destructive" onClick={() => { setConfirmDiscard(false); onClose() }}>Throw away</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>,
    document.body
  )
}

function Counter({ label, range, value, min, max, onChange }: { label: string; range: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-3 rounded-[20px] bg-surface-high px-4 py-2">
      <div className="min-w-0"><p className="text-base font-semibold">{label}</p><p className="text-sm text-ink-2">{range}</p></div>
      <Stepper value={value} onLess={() => onChange(Math.max(min, value - 1))} onMore={() => onChange(Math.min(max, value + 1))} lessDisabled={value <= min} moreDisabled={value >= max} lessLabel={`One ${label.toLowerCase()} table less`} moreLabel={`One ${label.toLowerCase()} table more`} />
    </div>
  )
}

function Success({ result, welcome, waHref, copied, copy, onClose }: {
  result: ProvisionResult; welcome: string; waHref: string; copied: string | null; copy: (t: string, k: string) => void; onClose: () => void
}) {
  const who = result.ownerCredentials
  const rows: [string, string, string][] = [
    ['Sign in at', `${window.location.origin}/login`, 'url'],
    ['Email', who.email, 'email'],
    ...(who.temporaryPassword ? ([['Starting password', who.temporaryPassword, 'pass']] as [string, string, string][]) : []),
  ]
  return (
    <div>
      <ToneShape tone="good" className="h-16 w-16" />
      <h2 className="mt-4 font-heading text-[26px] font-semibold leading-8">{result.outlet.name} is ready</h2>
      <p className="mt-1 text-[15px] leading-[22px] text-ink-2">
        {result.batchTablesCreated} tables and {result.menuItemsSeeded} dishes are set up. {who.welcomeLinkSent ? `We emailed ${who.email} a link to choose a password.` : `Send these details to ${who.name}.`}
      </p>

      <dl className="mt-4 divide-y divide-line">
        {rows.map(([k, v, key]) => (
          <div key={key} className="flex min-h-14 items-center gap-3">
            <div className="min-w-0 flex-1"><dt className="text-sm text-ink-2">{k}</dt><dd className="break-all text-base font-semibold">{v}</dd></div>
            <Button type="button" variant="ghost" size="sm" onClick={() => copy(v, key)} aria-label={`Copy ${k.toLowerCase()}`}>{copied === key ? <><Check className="h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy</>}</Button>
          </div>
        ))}
      </dl>
      {who.temporaryPassword && <p className="mt-2 text-sm text-ink-2">You see this password once. They choose their own when they first sign in.</p>}

      <div className="mt-5 grid gap-2">
        <a href={waHref} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'lg' })}><Send className="h-5 w-5" /> Send on WhatsApp</a>
        <Button type="button" variant="secondary" onClick={() => copy(welcome, 'wa')}>{copied === 'wa' ? <><Check className="h-5 w-5" /> Copied</> : <><Copy className="h-5 w-5" /> Copy the message</>}</Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1">
        <a href={`/r/${result.outlet.slug}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost' })}><ExternalLink className="h-4 w-4" /> Guest menu</a>
        <a href={`/kds/${result.outlet.slug}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost' })}><ExternalLink className="h-4 w-4" /> Kitchen screen</a>
        <Button type="button" variant="ghost" onClick={onClose} className="ml-auto">Done</Button>
      </div>
    </div>
  )
}

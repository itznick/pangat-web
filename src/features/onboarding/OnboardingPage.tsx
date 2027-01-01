import * as React from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Check, Loader2, Printer } from 'lucide-react'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { BookDemoModal } from '@/features/landing'
import { Button, buttonVariants } from '@/components/ui/button'
import { ChoiceMark, choiceRow } from '@/components/ui/choice'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Banner } from '@/components/ui/status'
import { Stepper } from '@/components/ui/stepper'
import { PrintableQrKitModal } from './components/PrintableQrKitModal'
import { useAuthStore } from '@/stores/useAuthStore'
import { useAdminStore } from '@/stores/useAdminStore'
import { api, ApiError, errMsg } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { OnboardPayload } from '@/types/domain'

const slugify = (t: string) => t.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
const EMAIL = /^\S+@\S+\.\S+$/
const UPI = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

const HEAD = [
  ['Let’s set up your restaurant', 'About ten minutes. Every step can be changed later.'],
  ['Where do you serve?', 'You can add more outlets later.'],
  ['How many tables?', 'Each one gets its own QR code.'],
  ['Start with a menu', 'Change any dish or price later.'],
  ['Who works with you?', 'Each person sees only their own work.'],
] as const

const MENUS = [
  ['pune_cafe', 'Pune café', 'Misal, poha, bun maska, chai'],
  ['south_indian', 'South Indian', 'Dosa, idli, uttapam, filter coffee'],
  ['empty', 'Empty', 'Add dishes yourself, or bring a spreadsheet'],
] as const

type Errors = Partial<Record<'brandName' | 'ownerFullName' | 'mobileNumber' | 'email' | 'password' | 'outletName' | 'slug' | 'upiVpa' | 'gstin' | 'gst' | 'managerEmail' | 'managerPassword' | 'kitchenPin' | 'code', string>>

/** Sign-up: five short steps, then the restaurant is ready. Nothing is created until the last step. */
export function OnboardingPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((s) => s.setSession)
  const [step, setStep] = React.useState(1)
  const [view, setView] = React.useState<'steps' | 'code' | 'ready' | 'closed'>('steps')
  const [busy, setBusy] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})
  const [problem, setProblem] = React.useState<{ title: string; text?: string; signIn?: boolean } | null>(null)
  const [code, setCode] = React.useState('')
  const [qrOpen, setQrOpen] = React.useState(false)
  const [demoOpen, setDemoOpen] = React.useState(false)
  const [ownSlug, setOwnSlug] = React.useState(false)
  const [gst, setGst] = React.useState('5')
  const [f, setF] = React.useState<OnboardPayload>({
    brandName: '', ownerFullName: '', mobileNumber: '', email: '', password: '',
    outletName: '', branchArea: '', slug: '', upiVpa: '', gstin: '',
    indoorTableCount: 6, outdoorTableCount: 2, menuPreset: 'pune_cafe', teamMode: 'solo',
    storeManager: { name: '', email: '', password: '' }, kitchenPin: '',
  })
  const set = (patch: Partial<OnboardPayload>) => setF((p) => {
    const next = { ...p, ...patch }
    // the web address follows the name until the owner writes their own
    if (!ownSlug && !('slug' in patch)) next.slug = slugify(`${next.outletName} ${next.branchArea ?? ''}`)
    return next
  })
  const manager = f.storeManager!

  const check = (n: number): Errors => {
    const e: Errors = {}
    if (n === 1) {
      if (!f.brandName.trim()) e.brandName = 'Write the name of your restaurant'
      if (!f.ownerFullName.trim()) e.ownerFullName = 'Write your name'
      if (f.mobileNumber.replace(/\D/g, '').length < 10) e.mobileNumber = 'Write a 10-digit phone number'
      if (!EMAIL.test(f.email.trim())) e.email = 'Write an email like asha@example.com'
      if (f.password.length < 10) e.password = `Use at least 10 characters. ${10 - f.password.length} more.`
    }
    if (n === 2) {
      if (!f.outletName.trim()) e.outletName = 'Write the outlet name'
      if (!f.slug.replace(/-+$/, '')) e.slug = 'Write a web address'
      if (f.upiVpa.trim() && !UPI.test(f.upiVpa.trim())) e.upiVpa = 'Write it like name@bank, or leave it empty'
      if (f.gstin?.trim() && !GSTIN.test(f.gstin.trim())) e.gstin = 'A GSTIN has 15 letters and numbers'
      if (gst === '' || Number(gst) > 28) e.gst = 'Between 0 and 28'
    }
    if (n === 5) {
      if (f.teamMode === 'with_team') {
        if (!EMAIL.test(manager.email.trim())) e.managerEmail = 'Write your manager’s email'
        if (manager.password.length < 10) e.managerPassword = 'Use at least 10 characters'
      }
      if (f.kitchenPin && !/^\d{4,6}$/.test(f.kitchenPin)) e.kitchenPin = 'Use 4 to 6 numbers'
    }
    return e
  }

  const next = async (e: React.FormEvent) => {
    e.preventDefault()
    const found = check(step)
    setErrors(found)
    setProblem(null)
    if (Object.keys(found).length) return
    if (step === 1 && !f.outletName) set({ outletName: f.brandName.trim() })
    if (step === 2) {
      setBusy(true)
      const taken = await api.restaurants.get(slugify(f.slug)).then(() => true, () => false)
      setBusy(false)
      if (taken) return setErrors({ slug: 'Already used. Try another.' })
      setOwnSlug(true)
      set({ slug: slugify(f.slug) })
    }
    if (step < 5) setStep(step + 1)
    else await create()
  }

  const sendCode = async () => {
    setCode('')
    await api.auth.requestSignupOtp(f.email.trim())
    setView('code')
  }

  const create = async (emailOtp?: string) => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await api.auth.onboard({
        ...f,
        emailOtp,
        brandName: f.brandName.trim(),
        ownerFullName: f.ownerFullName.trim(),
        mobileNumber: f.mobileNumber.trim(),
        email: f.email.trim(),
        outletName: f.outletName.trim(),
        branchArea: f.branchArea?.trim() || undefined,
        upiVpa: f.upiVpa.trim(),
        gstin: f.gstin?.trim() || undefined,
        gstPercentage: Number(gst),
        storeManager: f.teamMode === 'with_team' ? { name: manager.name.trim() || 'Manager', email: manager.email.trim(), password: manager.password } : undefined,
        kitchenPin: f.kitchenPin || undefined,
      })
      const user = {
        id: r.superOwner.id, name: r.superOwner.name, email: r.superOwner.email, role: r.superOwner.role,
        organizationId: r.organization.id, organizationName: r.organization.name || f.brandName, restaurantId: r.outlet.id, restaurantSlug: r.outlet.slug,
      }
      setSession(r.accessToken, user, { id: r.organization.id, name: r.organization.name, ownerId: r.superOwner.id }, [r.outlet], r.outlet)
      await useAdminStore.getState().fetchDashboardData(r.outlet.slug).catch(() => {})
      setView('ready')
    } catch (err) {
      const why = err instanceof ApiError ? err.code : undefined
      const text = errMsg(err)
      if (why === 'SIGNUP_CLOSED') setView('closed')
      else if (why === 'EMAIL_OTP_REQUIRED') await sendCode().catch((e) => setProblem({ title: 'The code could not be sent', text: errMsg(e) }))
      else if (why === 'EMAIL_OTP_INVALID') setErrors({ code: 'That code is not right, or it is too old. Ask for a new one.' })
      else if (/email address already exists/i.test(text)) { setView('steps'); setStep(1); setProblem({ title: 'You already have an account', text: 'Sign in with this email instead.', signIn: true }) }
      else if (/slug .*already exists/i.test(text)) { setView('steps'); setStep(2); setErrors({ slug: 'Already used. Try another.' }) }
      else { setView('steps'); setProblem({ title: 'We could not finish the set-up', text: `${text} Nothing you typed is lost.` }) }
    } finally {
      setBusy(false)
    }
  }

  if (view === 'ready')
    return (
      <AuthLayout title={`${f.outletName} is ready`} sub="Print your QR cards, then place a test order from your own phone.">
        <Banner tone="good">
          {f.indoorTableCount + f.outdoorTableCount} tables{f.menuPreset === 'empty' ? '' : ', a starter menu'} and your kitchen screen are set up.
        </Banner>
        {!f.upiVpa && <Banner tone="care">Add your UPI ID in Settings so that guests can pay you.</Banner>}
        <Button size="lg" className="w-full" onClick={() => navigate('/admin/dashboard')}>Open my restaurant</Button>
        <Button variant="secondary" className="w-full" onClick={() => setQrOpen(true)}><Printer className="h-5 w-5" /> Print QR cards</Button>
        <PrintableQrKitModal open={qrOpen} onClose={() => setQrOpen(false)} brandName={f.brandName} outletName={f.outletName} slug={f.slug} upiVpa={f.upiVpa} />
      </AuthLayout>
    )

  if (view === 'closed')
    return (
      <AuthLayout title="We add restaurants by hand for now" sub="Leave your number and we will set you up ourselves." back={{ to: '/', label: 'Home' }}>
        <Button size="lg" className="w-full" onClick={() => setDemoOpen(true)}>Book a free demo</Button>
        <BookDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
      </AuthLayout>
    )

  if (view === 'code')
    return (
      <AuthLayout title="Enter the code" sub={`We emailed 6 numbers to ${f.email.trim()}.`}>
        {problem && <Banner tone="stop" title={problem.title}>{problem.text}</Banner>}
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErrors({}); void create(code) }}>
          <Field label="Code from your email" htmlFor="signup-code" error={errors.code}>
            <Input id="signup-code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-invalid={!!errors.code} className="text-center text-2xl font-semibold tabular-nums tracking-[0.3em]" />
          </Field>
          <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6}>{busy && <Loader2 className="h-5 w-5 animate-spin" />} {busy ? 'Setting up…' : 'Finish'}</Button>
        </form>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" className="-ml-3 px-3" disabled={busy} onClick={() => { setErrors({}); void sendCode().catch((e) => setProblem({ title: 'The code could not be sent', text: errMsg(e) })) }}>Send a new code</Button>
          <Button variant="ghost" className="-mr-3 px-3" disabled={busy} onClick={() => { setView('steps'); setStep(1) }}>Change email</Button>
        </div>
      </AuthLayout>
    )

  const [title, sub] = HEAD[step - 1]
  const text = (id: keyof Errors & keyof OnboardPayload, label: string, props: React.ComponentProps<typeof Input> & { hint?: React.ReactNode; optional?: boolean } = {}) => {
    const { hint, optional, ...rest } = props
    return (
      <Field label={label} htmlFor={id} error={errors[id]} hint={hint} optional={optional}>
        <Input id={id} value={f[id] as string} onChange={(e) => set({ [id]: e.target.value })} aria-invalid={!!errors[id]} {...rest} />
      </Field>
    )
  }

  return (
    <AuthLayout
      title={title}
      sub={sub}
      back={{ to: '/', label: 'Home' }}
      footer={<p className="text-[15px] text-ink-2">Already with Pangat? <Link to="/login" className="inline-block py-2 font-semibold text-leaf underline-offset-4 hover:underline">Sign in</Link></p>}
    >
      <div role="img" aria-label={`Step ${step} of 5`} className="grid grid-cols-5 gap-1.5">
        {HEAD.map((h, i) => <span key={h[0]} className={cn('h-2 rounded-full', i < step ? 'bg-leaf' : 'bg-surface-high')} />)}
      </div>
      {problem && (
        <Banner tone={problem.signIn ? 'care' : 'stop'} title={problem.title} actions={problem.signIn && <Link to="/login" className={buttonVariants({ variant: 'secondary' })}>Sign in</Link>}>
          {problem.text}
        </Banner>
      )}

      <form key={step} noValidate onSubmit={next} className="space-y-4">
        {step === 1 && (
          <>
            {text('brandName', 'Restaurant name', { autoFocus: true, placeholder: 'Tulsi Cafe', maxLength: 120 })}
            {text('ownerFullName', 'Your name', { autoComplete: 'name', maxLength: 120 })}
            {text('mobileNumber', 'Phone', { type: 'tel', autoComplete: 'tel', maxLength: 30 })}
            {text('email', 'Email', { type: 'email', autoComplete: 'email', hint: 'You sign in with this.' })}
            <Field label="Password" htmlFor="password" error={errors.password} hint="At least 10 characters. Three random words work well.">
              <PasswordInput id="password" autoComplete="new-password" value={f.password} onChange={(e) => set({ password: e.target.value })} aria-invalid={!!errors.password} />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            {text('outletName', 'Outlet name', { autoFocus: true, maxLength: 120 })}
            <Field label="Area" optional htmlFor="area"><Input id="area" value={f.branchArea} onChange={(e) => set({ branchArea: e.target.value })} placeholder="Kothrud, Pune" maxLength={140} /></Field>
            {text('slug', 'Web address', {
              autoCapitalize: 'none', spellCheck: false, hint: `Guests see /r/${f.slug || 'tulsi-cafe'}. It cannot be changed later.`,
              onChange: (e) => { setOwnSlug(true); set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-') }) },
            })}
            {text('upiVpa', 'UPI ID', { optional: true, autoCapitalize: 'none', spellCheck: false, placeholder: 'name@bank', hint: 'Guests pay this directly.' })}
            <div className="grid gap-4 min-[420px]:grid-cols-[1fr_7.5rem]">
              {text('gstin', 'GSTIN', { optional: true, maxLength: 15, onChange: (e) => set({ gstin: e.target.value.toUpperCase() }) })}
              <Field label="GST rate (%)" htmlFor="gst" error={errors.gst}><Input id="gst" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value.replace(/[^\d.]/g, ''))} aria-invalid={!!errors.gst} /></Field>
            </div>
          </>
        )}

        {step === 3 && ([['indoorTableCount', 'Indoor', 'T', 1, 60], ['outdoorTableCount', 'Outdoor', 'OD', 0, 30]] as const).map(([key, label, letter, min, max]) => {
          const n = f[key]
          const last = `${letter}${String(n).padStart(2, '0')}`
          return (
            <div key={key} className="flex min-h-16 items-center justify-between gap-4 rounded-2xl bg-surface-high px-4 py-2">
              <div>
                <p className="text-base font-semibold">{label}</p>
                <p className="text-sm text-ink-2">{n === 0 ? 'None' : n === 1 ? `${letter}01` : `${letter}01 to ${last}`}</p>
              </div>
              <Stepper value={n} onLess={() => set({ [key]: n - 1 })} onMore={() => set({ [key]: n + 1 })} lessDisabled={n <= min} moreDisabled={n >= max} lessLabel={`Fewer ${label.toLowerCase()} tables`} moreLabel={`More ${label.toLowerCase()} tables`} />
            </div>
          )
        })}

        {step === 4 && (
          <fieldset className="space-y-2">
            <legend className="sr-only">Starter menu</legend>
            {MENUS.map(([id, label, what]) => (
              <Choice key={id} name="menu" on={f.menuPreset === id} onPick={() => set({ menuPreset: id })} label={label} what={what} />
            ))}
          </fieldset>
        )}

        {step === 5 && (
          <>
            <fieldset className="space-y-2">
              <legend className="sr-only">Team</legend>
              <Choice name="team" on={f.teamMode === 'solo'} onPick={() => set({ teamMode: 'solo' })} label="Just me for now" what="Add people any time in Settings" />
              <Choice name="team" on={f.teamMode === 'with_team'} onPick={() => set({ teamMode: 'with_team' })} label="Add a manager now" what="They cannot change your UPI ID, tax or plan" />
            </fieldset>
            {f.teamMode === 'with_team' && (
              <>
                <Field label="Manager’s name" htmlFor="m-name"><Input id="m-name" value={manager.name} onChange={(e) => set({ storeManager: { ...manager, name: e.target.value } })} /></Field>
                <Field label="Manager’s email" htmlFor="m-email" error={errors.managerEmail}><Input id="m-email" type="email" value={manager.email} onChange={(e) => set({ storeManager: { ...manager, email: e.target.value } })} aria-invalid={!!errors.managerEmail} /></Field>
                <Field label="Starting password" htmlFor="m-password" error={errors.managerPassword} hint="They choose their own when they first sign in."><PasswordInput id="m-password" autoComplete="new-password" value={manager.password} onChange={(e) => set({ storeManager: { ...manager, password: e.target.value } })} aria-invalid={!!errors.managerPassword} /></Field>
              </>
            )}
            {text('kitchenPin', 'Kitchen PIN', { optional: true, inputMode: 'numeric', maxLength: 6, hint: '4 to 6 numbers. Opens the kitchen screen.', onChange: (e) => set({ kitchenPin: e.target.value.replace(/\D/g, '') }) })}
          </>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          {step > 1 ? <Button type="button" variant="ghost" className="-ml-3" disabled={busy} onClick={() => { setErrors({}); setProblem(null); setStep(step - 1) }}>Back</Button> : <span />}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : step === 5 && <Check className="h-5 w-5" />}
            {step === 5 ? (busy ? 'Setting up…' : 'Finish') : 'Next'}
            {step < 5 && !busy && <ArrowRight className="h-5 w-5" />}
          </Button>
        </div>
      </form>
    </AuthLayout>
  )
}

function Choice({ name, on, onPick, label, what }: { name: string; on: boolean; onPick: () => void; label: string; what: string }) {
  return (
    <label className={choiceRow(on)}>
      <input type="radio" name={name} className="sr-only" checked={on} onChange={onPick} />
      <ChoiceMark on={on} />
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-sm">{what}</span></span>
    </label>
  )
}

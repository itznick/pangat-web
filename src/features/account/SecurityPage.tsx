import { useEffect, useState } from 'react'
import { PasswordInput } from "@/components/ui/password-input"
import { Navigate, useNavigate } from 'react-router'
import { Copy, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Banner } from '@/components/ui/status'
import { QrCodeImage } from '@/components/ui/QrCodeImage'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { api, errMsg } from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { AuthLayout } from '@/features/auth/AuthLayout'

type Phase = 'loading' | 'off' | 'scan' | 'codes' | 'on'

/** Two-factor sign-in with an authenticator app. Available to every signed-in person; platform administrators can be required to use it. */
export function SecurityPage() {
  const navigate = useNavigate()
  const { token, user, setSession } = useAuthStore()
  const [phase, setPhase] = useState<Phase>('loading')
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [recovery, setRecovery] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const required = Boolean(user?.mustEnrollTotp)

  useEffect(() => {
    if (!token) return
    api.auth.me().then((m) => setPhase(m.totpEnabled ? 'on' : 'off')).catch(() => setPhase('off'))
  }, [token])

  if (!token || !user) return <Navigate to="/login" replace />
  const home = user.role === 'PLATFORM_SUPER_ADMIN' ? '/super-admin' : user.role === 'CHEF' ? (user.restaurantSlug ? `/kds/${user.restaurantSlug}` : '/admin') : '/admin'

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const refreshFlags = (totpEnabled: boolean) => setSession(token, { ...user, totpEnabled, mustEnrollTotp: false })

  const spin = busy && <Loader2 className="h-5 w-5 animate-spin" />
  const TITLE: Record<Phase, string> = { loading: 'Two-step sign-in', off: 'Two-step sign-in', scan: 'Scan this with your phone', codes: 'Save these codes', on: 'Two-step sign-in is on' }
  const SUB: Record<Phase, string> = {
    loading: '',
    off: 'A code from your phone, as well as your password. Even a stolen password is not enough.',
    scan: 'Use any authenticator app, such as Google Authenticator or Microsoft Authenticator.',
    codes: 'If you lose your phone, each one lets you in once. This is the only time we show them.',
    on: 'We ask for a code from your phone each time you sign in.',
  }
  return (
    <AuthLayout title={TITLE[phase]} sub={SUB[phase]} back={required ? undefined : { to: home, label: 'Back' }}>
      {required && <Banner tone="care" title="Your role needs this">Turn it on to continue.</Banner>}
      {error && <Banner tone="stop">{error}</Banner>}
      {phase === 'loading' && <p className="flex items-center gap-2 text-base text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading…</p>}

      {phase === 'off' && (
        <Button size="lg" className="w-full" disabled={busy} onClick={() => void run(async () => { setSetup(await api.auth.twoFactorSetup()); setPhase('scan') })}>{spin} Turn it on</Button>
      )}

      {phase === 'scan' && setup && (
        <>
          <div className="mx-auto w-fit rounded-3xl bg-white p-4"><QrCodeImage value={setup.otpauthUrl} size={200} /></div>
          <details className="text-base">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-leaf">Cannot scan? Type this key</summary>
            <p className="break-all rounded-2xl bg-surface-high p-4 text-center font-semibold tabular-nums">{setup.secret.match(/.{1,4}/g)?.join(' ')}</p>
          </details>
          <Field label="Then type the 6 numbers it shows" htmlFor="app-code">
            <Input id="app-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} className="text-center text-2xl font-semibold tabular-nums tracking-[0.3em]" />
          </Field>
          <Button size="lg" className="w-full" disabled={busy || code.replace(/\s/g, '').length !== 6} onClick={() => void run(async () => { const r = await api.auth.twoFactorEnable(code.replace(/\s/g, '')); setRecovery(r.recoveryCodes); refreshFlags(true); setCode(''); setPhase('codes') })}>{spin} Turn on</Button>
        </>
      )}

      {phase === 'codes' && (
        <>
          <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 rounded-2xl bg-surface-high p-4 text-base font-semibold tabular-nums min-[380px]:grid-cols-2">{recovery.map((c) => <li key={c}>{c}</li>)}</ul>
          <Button variant="secondary" className="w-full" onClick={() => { void navigator.clipboard?.writeText(recovery.join('\n')).then(() => toast.success('Copied')) }}><Copy className="h-5 w-5" /> Copy</Button>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-5 w-5 accent-[var(--leaf)]" /> I have saved them</label>
          <Button size="lg" className="w-full" disabled={!saved} onClick={() => { setRecovery([]); navigate(home, { replace: true }) }}>Done</Button>
        </>
      )}

      {phase === 'on' && (
        <details className="text-base">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-kokum">Turn it off</summary>
          <div className="mt-3 space-y-4">
            <Field label="Your password" htmlFor="off-password"><PasswordInput id="off-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <Field label="Code from your app" htmlFor="off-code" hint="A recovery code works too."><Input id="off-code" inputMode="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Button variant="destructive" className="w-full" disabled={busy || !password || !code} onClick={() => void run(async () => { await api.auth.twoFactorDisable(password, code); refreshFlags(false); setPassword(''); setCode(''); setPhase('off'); toast.success('Two-step sign-in is off') })}>{spin} Turn it off</Button>
          </div>
        </details>
      )}
    </AuthLayout>
  )
}

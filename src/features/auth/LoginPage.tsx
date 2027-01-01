import { useState } from 'react'
import { PasswordInput } from "@/components/ui/password-input"
import { useNavigate, Link, Navigate, useSearchParams } from 'react-router'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Banner } from '@/components/ui/status'
import { api, errMsg } from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { useAdminStore } from '@/stores/useAdminStore'
import { CookingPot, Loader2 } from 'lucide-react'
import { BookDemoModal } from '@/features/landing'
import { AuthLayout } from './AuthLayout'

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const setSession = useAuthStore((s) => s.setSession)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)

  const resetToken = searchParams.get('resetToken') || ''
  const initialTab = searchParams.get('tab') === 'pin' ? 'pin' : 'credentials'
  const initialSlug = searchParams.get('slug') || ''

  const [mode, setMode] = useState<'credentials' | 'pin' | 'forgot' | 'reset'>(resetToken ? 'reset' : initialTab)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pinCode, setPinCode] = useState('')
  // Platform admins can be asked for a 6-digit emailed code after the password is accepted
  const [otpStep, setOtpStep] = useState(false)
  const [otp, setOtp] = useState('')
  // After the password, accounts with an authenticator app also enter its 6-digit code (or a recovery code)
  const [totpStep, setTotpStep] = useState(false)
  const [totp, setTotp] = useState('')
  const [outletSlug, setOutletSlug] = useState(initialSlug)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [bookDemoOpen, setBookDemoOpen] = useState(false)
  const existingUser = useAuthStore((s) => s.user)
  const existingToken = useAuthStore((s) => s.token)

  // Already signed in: don't make people sign in again, send them where they work
  // A kitchen account without a known outlet stays on this page (sending it to /login again looped forever).
  const kitchenSlug = useAuthStore.getState().currentOutlet?.slug || existingUser?.restaurantSlug
  if (existingUser && existingToken && !isLoading && (existingUser.role !== 'CHEF' || kitchenSlug)) {
    const role = existingUser.role
    const home = role === 'PLATFORM_SUPER_ADMIN' ? '/super-admin' : role === 'CHEF' ? `/kds/${kitchenSlug}` : '/admin'
    return <Navigate to={home} replace />
  }

  const handleLogin = async (e?: React.FormEvent, resendCode = false) => {
    e?.preventDefault()
    setIsLoading(true)
    setErrorMsg(null)
    setNotice(null)

    if (mode === 'forgot') {
      try {
        const r = await api.auth.forgotPassword(email.trim())
        setNotice(r.message || 'If that email is registered, a reset link is on its way.')
      } catch (err) {
        setErrorMsg(errMsg(err))
      } finally {
        setIsLoading(false)
      }
      return
    }

    if (mode === 'reset') {
      if (newPassword.length < 10) {
        setErrorMsg('Use at least 10 characters')
        setIsLoading(false)
        return
      }
      if (newPassword !== confirmPassword) {
        setErrorMsg('The two passwords are different')
        setIsLoading(false)
        return
      }
      try {
        await api.auth.resetPassword(resetToken, newPassword)
        setNewPassword('')
        setConfirmPassword('')
        setNotice('Password saved. Sign in with the new one.')
        setMode('credentials')
        navigate('/login', { replace: true })
      } catch (err) {
        setErrorMsg(errMsg(err, 'This link has expired. Ask for a new one.'))
      } finally {
        setIsLoading(false)
      }
      return
    }

    try {
      if (mode === 'pin') {
        const cleanPin = pinCode.trim()
        if (!cleanPin || cleanPin.length < 4) {
          setErrorMsg('Write the kitchen PIN. It has 4 to 6 numbers.')
          setIsLoading(false)
          return
        }

        if (!outletSlug.trim()) {
          setErrorMsg('Write your outlet ID. It is the last part of your kitchen screen’s link.')
          setIsLoading(false)
          return
        }
        const res = await api.auth.kdsPinLogin({
          pinCode: cleanPin,
          outletSlug: outletSlug.trim(),
        })

        const activeOutlet = res.outlet || res.outlets?.[0]
        setSession(
          res.accessToken,
          res.user,
          res.organization || null,
          res.outlets || (activeOutlet ? [activeOutlet] : []),
          activeOutlet
        )

        const targetSlug = outletSlug.trim() || activeOutlet?.slug || res.user?.restaurantSlug || ''
        if (!targetSlug) { setErrorMsg('Write your outlet ID.'); return }
        navigate(`/kds/${targetSlug}`, { replace: true })
        return
      }

      const res = await api.auth.login({ email: email.trim(), password, ...(otpStep && !resendCode && otp.trim() ? { otp: otp.trim() } : {}), ...(totpStep && totp.trim() ? { totp: totp.trim() } : {}) })

      if ('totpRequired' in res) {
        setTotpStep(true)
        setTotp('')
        setNotice(res.message || 'Enter the 6-digit code from your authenticator app.')
        return
      }

      if ('otpRequired' in res) {
        setOtpStep(true)
        setOtp('')
        setNotice(res.message || 'We emailed you a 6-digit code.')
        return
      }

      setSession(
        res.accessToken,
        res.user,
        res.organization || null,
        res.outlets || [],
        res.outlets?.[0]
      )

      // Administrators whose role requires two-factor must turn it on before anything else
      if (res.user?.mustEnrollTotp && !res.user?.mustChangePassword) {
        navigate('/account/security', { replace: true })
        return
      }

      // A temporary or someone-else-chosen password must be replaced first
      if (res.user?.mustChangePassword) {
        navigate('/change-password', { replace: true })
        return
      }

      // Strict role check: only PLATFORM_SUPER_ADMIN routes to /super-admin
      if (res.user?.role === 'PLATFORM_SUPER_ADMIN') {
        navigate('/super-admin', { replace: true })
        return
      }

      const activeSlug = res.outlets?.[0]?.slug || res.user?.restaurantSlug
      if (activeSlug) {
        await fetchDashboardData(activeSlug).catch(() => {})
      }

      navigate('/admin', { replace: true })
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string | string[] } }; message?: string }
      const m = e.response?.data?.message
      // errMsg keeps the reference number of a server fault, so the owner can quote it to support
      setErrorMsg((Array.isArray(m) ? m.join('. ') : m) || errMsg(err, 'The email or password is not right.'))
    } finally {
      setIsLoading(false)
    }
  }

  const go = (next: typeof mode) => {
    setMode(next)
    setErrorMsg(null)
    setNotice(null)
    // a code step belongs to the account it was asked for: switching starts over
    setOtpStep(false); setTotpStep(false); setOtp(''); setTotp('')
    if (resetToken && next === 'credentials') navigate('/login', { replace: true })
  }
  const codeStep = mode === 'credentials' && (otpStep || totpStep)
  const title = codeStep ? 'Your 6-number code' : { credentials: 'Welcome back', pin: 'Kitchen screen', forgot: 'Forgot your password?', reset: 'Choose a new password' }[mode]
  const sub = codeStep
    ? totpStep ? 'Open the authenticator app on your phone.' : 'We emailed it to you.'
    : { credentials: undefined, pin: 'Opens the kitchen screen and nothing else.', forgot: 'We will email you a link.', reset: undefined }[mode]
  const code = 'text-center text-2xl font-semibold tabular-nums tracking-[0.3em]'
  const incomplete = mode === 'credentials' ? !email || !password || (otpStep && otp.length !== 6) || (totpStep && !totp.trim()) : mode === 'pin' ? !pinCode || !outletSlug : mode === 'forgot' ? !email : !newPassword || !confirmPassword

  return (
    <>
      <AuthLayout
        title={title}
        sub={sub}
        back={{ to: '/', label: 'Home' }}
        footer={
          <div className="space-y-1 text-center text-[15px] text-ink-2">
            <p>New to Pangat? <Button type="button" variant="ghost" className="px-2" onClick={() => setBookDemoOpen(true)}>Book a free demo</Button></p>
            <p>By signing in you agree to our <Link to="/terms" className="inline-block py-2 font-semibold text-leaf underline-offset-4 hover:underline">Terms</Link> and <Link to="/privacy" className="inline-block py-2 font-semibold text-leaf underline-offset-4 hover:underline">Privacy</Link>.</p>
          </div>
        }
      >
        {notice && <Banner tone="good">{notice}</Banner>}
        {errorMsg && <Banner tone="stop">{errorMsg}</Banner>}

        <form onSubmit={handleLogin} className="space-y-4">
          {mode === 'forgot' && (
            <Field label="Email" htmlFor="email"><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
          )}

          {mode === 'reset' && (
            <>
              <Field label="New password" htmlFor="new-password" hint="At least 10 characters. Three random words work well.">
                <PasswordInput id="new-password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required autoFocus minLength={10} />
              </Field>
              <Field label="Again" htmlFor="confirm-password"><PasswordInput id="confirm-password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></Field>
            </>
          )}

          {mode === 'credentials' && (
            // once a code is asked for, the email and password stay in the page (and in the password manager) but step aside
            <div className={codeStep ? 'hidden' : 'space-y-4'}>
              <Field label="Email" htmlFor="email">
                <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setOtpStep(false); setTotpStep(false); setOtp(''); setTotp('') }} required autoFocus />
              </Field>
              <Field label="Password" htmlFor="password">
                <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
            </div>
          )}

          {mode === 'pin' && (
            <>
              <Field label="Outlet ID" htmlFor="slug" hint="The last part of your kitchen screen’s link.">
                <Input id="slug" type="text" value={outletSlug} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setOutletSlug(e.target.value.trim().toLowerCase())} placeholder="tulsi-cafe" required />
              </Field>
              <Field label="Kitchen PIN" htmlFor="pin" hint="4 to 6 numbers. Your owner or manager sets it in Settings.">
                <Input id="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))} className={code} required autoFocus />
              </Field>
            </>
          )}

          {mode === 'credentials' && totpStep && (
            <Field label="Code from your app" htmlFor="totp" hint="Lost your phone? Use one of your recovery codes here.">
              <Input id="totp" inputMode="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} className={code} required autoFocus />
            </Field>
          )}
          {mode === 'credentials' && otpStep && (
            <Field label="Code from your email" htmlFor="otp">
              <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} className={code} required autoFocus />
            </Field>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={isLoading || incomplete}>
            {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
            {isLoading
              ? mode === 'forgot' ? 'Sending…' : mode === 'reset' ? 'Saving…' : 'Signing in…'
              : mode === 'credentials' ? (codeStep ? 'Continue' : 'Sign in') : mode === 'pin' ? 'Open kitchen screen' : mode === 'forgot' ? 'Email me a link' : 'Save password'}
          </Button>
        </form>

        <div className="flex flex-wrap justify-between gap-x-2">
          {mode === 'credentials' && !codeStep && (
            <>
              <Button type="button" variant="ghost" className="-ml-3 px-3" onClick={() => go('forgot')}>Forgot your password?</Button>
              <Button type="button" variant="ghost" className="-mr-3 px-3" onClick={() => go('pin')}><CookingPot className="h-5 w-5" /> Kitchen PIN</Button>
            </>
          )}
          {codeStep && otpStep && <Button type="button" variant="ghost" className="-ml-3 px-3" disabled={isLoading} onClick={() => void handleLogin(undefined, true)}>Send a new code</Button>}
          {(mode !== 'credentials' || codeStep) && <Button type="button" variant="ghost" className="-ml-3 px-3" onClick={() => go('credentials')}>{mode === 'pin' ? 'Use email instead' : 'Back to sign in'}</Button>}
        </div>
      </AuthLayout>

      <BookDemoModal isOpen={bookDemoOpen} onClose={() => setBookDemoOpen(false)} />
    </>
  )
}

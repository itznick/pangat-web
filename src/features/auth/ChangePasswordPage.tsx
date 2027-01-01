import { useState } from 'react'
import { PasswordInput } from "@/components/ui/password-input"
import { Navigate, useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Banner } from '@/components/ui/status'
import { api, errMsg } from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { AuthLayout } from './AuthLayout'

/** Shown after signing in with a temporary password (or one someone else chose): nothing else works until the person picks their own. */
export function ChangePasswordPage() {
  const navigate = useNavigate()
  const { token, user, organization, outlets, currentOutlet, setSession, logout } = useAuthStore()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!token || !user) return <Navigate to="/login" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (next.length < 10) return setError('Use at least 10 characters')
    if (next !== again) return setError('The two new passwords are different')
    setBusy(true)
    try {
      const r = await api.auth.changePassword({ currentPassword: current, newPassword: next })
      setSession(r.accessToken, { ...user, mustChangePassword: false }, organization, outlets, currentOutlet ?? undefined)
      const role = user.role
      navigate(role === 'PLATFORM_SUPER_ADMIN' ? '/super-admin' : role === 'CHEF' ? ((currentOutlet?.slug || user.restaurantSlug) ? `/kds/${currentOutlet?.slug || user.restaurantSlug}` : '/admin') : '/admin', { replace: true })
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  const fields = [
    ['current', 'Temporary password', current, setCurrent, 'current-password', undefined],
    ['new', 'New password', next, setNext, 'new-password', 'At least 10 characters. Three random words work well.'],
    ['repeat', 'Again', again, setAgain, 'new-password', undefined],
  ] as const
  return (
    <AuthLayout title="Choose your own password" sub="You came in with a temporary one. Pick one only you know.">
      <form onSubmit={submit} className="space-y-4">
        {error && <Banner tone="stop">{error}</Banner>}
        {fields.map(([id, label, value, setter, auto, hint]) => (
          <Field key={id} label={label} htmlFor={`${id}-password`} hint={hint}>
            <PasswordInput id={`${id}-password`} autoComplete={auto} value={value} onChange={(e) => setter(e.target.value)} required />
          </Field>
        ))}
        <Button type="submit" size="lg" className="w-full" disabled={busy || !current || !next || !again}>{busy && <Loader2 className="h-5 w-5 animate-spin" />} {busy ? 'Saving…' : 'Save and continue'}</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => { logout(); navigate('/login', { replace: true }) }}>Sign out</Button>
      </form>
    </AuthLayout>
  )
}

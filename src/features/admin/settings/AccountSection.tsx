import * as React from "react"
import { Eye, EyeOff, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { useAuthStore } from "@/stores/useAuthStore"
import { Card, Field, Input } from "./parts"

/** The signed-in person's own profile and password. */
export function AccountSection() {
  const user = useAuthStore((s) => s.user)
  const [name, setName] = React.useState(user?.name ?? "")
  const [phone, setPhone] = React.useState("")
  const [savingProfile, setSavingProfile] = React.useState(false)
  const [cur, setCur] = React.useState("")
  const [next, setNext] = React.useState("")
  const [again, setAgain] = React.useState("")
  const [show, setShow] = React.useState(false)
  const [savingPw, setSavingPw] = React.useState(false)
  const [pwError, setPwError] = React.useState<string | null>(null)

  React.useEffect(() => {
    api.auth.me().then((m) => { setName(m.name); setPhone(m.phone ?? "") }).catch(() => {})
  }, [])

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    try {
      await api.auth.updateProfile({ name: name.trim(), phone: phone.trim() })
      const u = useAuthStore.getState()
      if (u.user && u.token) u.setSession(u.token, { ...u.user, name: name.trim() })
      toast.success("Profile saved")
    } catch (e2) {
      toast.error(errMsg(e2))
    } finally {
      setSavingProfile(false)
    }
  }

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwError(null)
    if (next.length < 10) return setPwError("Use at least 10 characters for the new password")
    if (next !== again) return setPwError("The two new passwords do not match")
    setSavingPw(true)
    try {
      const r = await api.auth.changePassword({ currentPassword: cur, newPassword: next })
      const u = useAuthStore.getState()
      if (u.user) u.setSession(r.accessToken, u.user) // keep this device signed in with the fresh token
      setCur(""); setNext(""); setAgain("")
      toast.success(r.message || "Password updated")
    } catch (e2) {
      setPwError(errMsg(e2))
    } finally {
      setSavingPw(false)
    }
  }

  return (
    <>
      <Card title="You" desc={user?.email ? `Signed in as ${user.email}` : undefined}>
        <form onSubmit={saveProfile} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name"><Input value={name} onChange={setName} autoComplete="name" /></Field>
            <Field label="Phone" optional><Input value={phone} onChange={setPhone} inputMode="tel" autoComplete="tel" /></Field>
          </div>
          <Button type="submit" variant="secondary" disabled={savingProfile || name.trim().length < 2}>{savingProfile && <Loader2 className="h-5 w-5 animate-spin" />} Save profile</Button>
        </form>
      </Card>

      <Card title="Password" desc="You stay signed in here. Every other device is signed out.">
        <form onSubmit={savePassword} className="space-y-5">
          <Field label="Current password"><Input value={cur} onChange={setCur} type={show ? "text" : "password"} autoComplete="current-password" /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="New password" hint="At least 10 characters. Three random words work well."><Input value={next} onChange={setNext} type={show ? "text" : "password"} autoComplete="new-password" /></Field>
            <Field label="Repeat new password"><Input value={again} onChange={setAgain} type={show ? "text" : "password"} autoComplete="new-password" /></Field>
          </div>
          {pwError && <Banner tone="stop">{pwError}</Banner>}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="secondary" disabled={savingPw || !cur || !next || !again}>{savingPw && <Loader2 className="h-5 w-5 animate-spin" />} Update password</Button>
            <Button type="button" variant="ghost" onClick={() => setShow((v) => !v)}>{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />} {show ? "Hide" : "Show"} passwords</Button>
          </div>
        </form>
      </Card>
    </>
  )
}

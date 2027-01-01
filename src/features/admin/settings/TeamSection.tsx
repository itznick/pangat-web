import * as React from "react"
import { useQuery } from "@/hooks/useQuery"
import { Ban, Copy, Loader2, UserPlus, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChoiceMark, choiceRow } from "@/components/ui/choice"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty"
import { selectClass } from "@/components/ui/field"
import { Banner, StatusBadge } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { useAuthStore } from "@/stores/useAuthStore"
import type { StaffMember } from "@/types/domain"
import { cn } from "@/lib/utils"
import { Card, Field, Input } from "./parts"
import { useBilling } from "@/features/subscriptions/billing"

const ROLES: { value: StaffMember["role"]; label: string; hint: string }[] = [
  { value: "STORE_MANAGER", label: "Manager", hint: "Everything except tax, UPI ID and plan" },
  { value: "CASHIER", label: "Cashier", hint: "Floor, orders and taking money" },
  { value: "STEWARD", label: "Steward", hint: "The floor: tables and taking orders" },
  { value: "CHEF", label: "Chef", hint: "The kitchen screen only" },
]
const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r

/** Owner-only: hire, change role, deactivate and reset passwords for the current outlet's team. */
export function TeamSection() {
  const outlet = useAuthStore((s) => s.currentOutlet)
  const me = useAuthStore((s) => s.user)
  const isOwner = me?.role === "SUPER_OWNER"
  // T-066: seats used, counted the way the server counts them (active people, not the owner or the kitchen station login)
  const billing = useBilling()
  const seatLimit = billing.entitlements?.limits.maxStaffPerOutlet ?? 0
  const team = useQuery<StaffMember[]>(() => api.staff.list(outlet?.id as string), outlet?.id ?? "", { enabled: !!outlet?.id })
  const rows: StaffMember[] | null = team.data ?? team.lastData ?? null // same outlet only (see useQuery)
  const error: string | null = team.error ? errMsg(team.error) : null
  const [busy, setBusy] = React.useState<string | null>(null)
  const [adding, setAdding] = React.useState(false)
  const [temp, setTemp] = React.useState<{ name: string; email: string; password: string } | null>(null)
  const [off, setOff] = React.useState<StaffMember | null>(null)
  const [pinFor, setPinFor] = React.useState<StaffMember | null>(null)

  const load = async () => team.reload()

  const act = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id)
    try {
      await fn()
      toast.success(ok)
      await load()
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  if (!outlet?.id) return <Card title="Team"><p className="text-[15px] text-ink-2">Choose an outlet first.</p></Card>

  const used = (rows ?? []).filter((m) => m.isActive && !String(m.email || "").toLowerCase().endsWith("@stations.pangat.app")).length
  const full = seatLimit > 0 && used >= seatLimit
  const resetPassword = async (m: StaffMember) => {
    setBusy(m.id)
    try {
      const r = await api.staff.resetPassword(outlet.id, m.id)
      setTemp({ name: m.name, email: r.email, password: r.temporaryPassword })
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Card
        title="Team"
        desc={rows !== null && seatLimit > 0 ? `${used} of ${seatLimit} places used${full ? ". Change your plan to add more people." : "."}` : "Each person sees only their own work."}
        error={error ?? undefined}
        actions={isOwner && rows !== null && rows.length > 0 && <Button type="button" onClick={() => setAdding(true)}><UserPlus className="h-5 w-5" /> Add team member</Button>}
      >
        {rows === null ? (
          !error && <p role="status" className="flex items-center gap-2 text-[15px] text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading your team…</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="It’s just you for now" action={isOwner && <Button type="button" onClick={() => setAdding(true)}><UserPlus className="h-5 w-5" /> Add team member</Button>}>Add your cashier, stewards and chef. Each one sees only their own work.</EmptyState>
        ) : (
          <ul className="-my-4 divide-y divide-line">
            {rows.map((m) => (
              <li key={m.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <span aria-hidden className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full font-heading text-base font-semibold", m.isActive ? "bg-mist text-on-mist" : "bg-ash-soft text-on-ash-soft")}>{m.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="break-words text-base font-semibold leading-6">{m.name}</p>
                    <p className="break-words text-sm leading-5 text-ink-2">{m.email}</p>
                  </div>
                  {!m.isActive && <StatusBadge tone="quiet" icon={Ban}>Switched off</StatusBadge>}
                  {isOwner ? (
                    <select aria-label={`Role for ${m.name}`} value={m.role} disabled={busy === m.id} onChange={(e) => void act(m.id, () => api.staff.update(outlet.id, m.id, { role: e.target.value as StaffMember["role"] }), "Job changed")} className={cn(selectClass, "h-11 w-auto text-[15px] font-semibold")}>
                      {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  ) : (
                    <span className="text-[15px] font-semibold">{roleLabel(m.role)}</span>
                  )}
                </div>
                {isOwner && (
                  <div className="-mb-1.5 mt-1.5 flex flex-wrap sm:pl-11">
                    {m.role === "CHEF" && <Button type="button" variant="ghost" className="px-4" disabled={busy === m.id} onClick={() => setPinFor(m)}>{m.hasKitchenPin ? "Change PIN" : "Set PIN"}</Button>}
                    <Button type="button" variant="ghost" className="px-4" disabled={busy === m.id} onClick={() => void resetPassword(m)}>Reset password</Button>
                    {m.isActive
                      ? <Button type="button" variant="ghost" className="px-4 text-kokum" disabled={busy === m.id} onClick={() => setOff(m)}>Switch off</Button>
                      : <Button type="button" variant="ghost" className="px-4" disabled={busy === m.id} onClick={() => void act(m.id, () => api.staff.update(outlet.id, m.id, { isActive: true }), `${m.name} can sign in again`)}>Switch on</Button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!isOwner && <p className="text-[15px] text-ink-2">Only the owner can add or change people.</p>}
      </Card>

      <AddMember open={adding} outletId={outlet.id} onDone={() => { setAdding(false); void load() }} onClose={() => setAdding(false)} />

      <Dialog open={!!off} onOpenChange={() => setOff(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Switch off {off?.name}’s sign-in?</DialogTitle>
            <DialogDescription>They are signed out everywhere now. Everything they did stays in your records, and you can switch it back on later.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOff(null)}>Keep it on</Button>
            <Button type="button" variant="destructive" disabled={!!busy} onClick={() => { const m = off!; setOff(null); void act(m.id, () => api.staff.update(outlet.id, m.id, { isActive: false }), `${m.name} is signed out`) }}>Switch off</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PinDialog key={pinFor?.id ?? "none"} member={pinFor} onClose={() => setPinFor(null)} onSave={(pin) => { const m = pinFor!; setPinFor(null); void act(m.id, () => api.staff.setPin(outlet.id, m.id, pin), "Personal PIN saved") }} />

      <Dialog open={!!temp} onOpenChange={() => setTemp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New password for {temp?.name}</DialogTitle>
            <DialogDescription>You see it only once. Tell them in private. They choose their own when they sign in as {temp?.email}.</DialogDescription>
          </DialogHeader>
          <p className="break-all rounded-[20px] bg-surface px-4 py-4 text-center font-heading text-2xl font-semibold">{temp?.password}</p>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(temp?.password ?? ""); toast.success("Copied") }}><Copy className="h-5 w-5" /> Copy</Button>
            <Button type="button" onClick={() => setTemp(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function PinDialog({ member, onClose, onSave }: { member: StaffMember | null; onClose: () => void; onSave: (pin: string) => void }) {
  const [pin, setPin] = React.useState("")
  const valid = /^\d{4,6}$/.test(pin)
  return (
    <Dialog open={!!member} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Kitchen PIN for {member?.name}</DialogTitle>
          <DialogDescription>They open the kitchen screen with it, and what they do there is kept under their name.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (valid) onSave(pin) }}>
          <Field label="PIN" hint="4 to 6 numbers"><Input value={pin} onChange={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="off" autoFocus /></Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Not now</Button>
            <Button type="submit" disabled={!valid}>Save PIN</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AddMember({ open, outletId, onDone, onClose }: { open: boolean; outletId: string; onDone: () => void; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a team member</DialogTitle></DialogHeader>
        <MemberForm outletId={outletId} onDone={onDone} onCancel={onClose} />
      </DialogContent>
    </Dialog>
  )
}

function MemberForm({ outletId, onDone, onCancel }: { outletId: string; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = React.useState({ name: "", email: "", phone: "", password: "", role: "CASHIER" as StaffMember["role"] })
  const [saving, setSaving] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const valid = form.name.trim().length > 1 && /\S+@\S+\.\S+/.test(form.email) && form.password.length >= 10

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setSaving(true)
    setErr(null)
    try {
      await api.staff.create(outletId, { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined, password: form.password, role: form.role })
      toast.success(`${form.name.trim()} can now sign in`)
      onDone()
    } catch (e2) {
      setErr(errMsg(e2))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name"><Input value={form.name} onChange={(v) => set("name", v)} autoFocus autoComplete="off" /></Field>
        <Field label="Phone" optional><Input value={form.phone} onChange={(v) => set("phone", v)} inputMode="tel" /></Field>
      </div>
      <Field label="Email (their login)"><Input value={form.email} onChange={(v) => set("email", v)} type="email" autoCapitalize="none" autoComplete="off" /></Field>
      <fieldset>
        <legend className="mb-1.5 text-[15px] font-semibold leading-5">Job</legend>
        <div role="radiogroup" aria-label="Job" className="space-y-2">
          {ROLES.map((r) => (
            <label key={r.value} className={choiceRow(form.role === r.value)}>
              <input type="radio" name="role" className="sr-only" checked={form.role === r.value} onChange={() => set("role", r.value)} />
              <ChoiceMark on={form.role === r.value} />
              <span className="min-w-0"><span className="block text-base font-semibold leading-6">{r.label}</span><span className="block text-sm leading-5">{r.hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Starting password" hint="At least 10 characters. They choose their own when they first sign in."><Input value={form.password} onChange={(v) => set("password", v)} type="text" autoComplete="off" /></Field>
      {err && <Banner tone="stop">{err}</Banner>}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>Not now</Button>
        <Button type="submit" disabled={!valid || saving}>{saving && <Loader2 className="h-5 w-5 animate-spin" />} Add team member</Button>
      </DialogFooter>
    </form>
  )
}

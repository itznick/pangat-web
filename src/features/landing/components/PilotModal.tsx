import * as React from "react"
import { Loader2 } from "lucide-react"
import { ConsentCheckbox } from "@/features/legal/ConsentCheckbox"
import { Button } from "@/components/ui/button"
import { CloseButton } from "@/components/ui/close-button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, selectClass } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import type { PilotIntent } from "./Pricing"

interface PilotModalProps {
  isOpen: boolean
  onClose: () => void
  /** Set when the visitor came from a plan or trial button */
  intent?: PilotIntent
}
const TIMES = ["Any time", "In the morning", "After 4 pm"]
const TABLES = ["1-5 tables", "6-12 tables", "13-24 tables", "25-40 tables", "40+ tables"]
type Key = "name" | "restaurantName" | "phone" | "city"

export function PilotModal({ isOpen, onClose, intent }: PilotModalProps) {
  const enterprise = intent?.kind === "enterprise"
  const trial = intent?.kind === "trial"
  const [form, setForm] = React.useState({ name: "", restaurantName: "", phone: "", city: "" })
  const [time, setTime] = React.useState(TIMES[0])
  const [tableCount, setTableCount] = React.useState(TABLES[1])
  const [consent, setConsent] = React.useState(false)
  const [errors, setErrors] = React.useState<Partial<Record<Key | "consent", string>>>({})
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [done, setDone] = React.useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const digits = form.phone.replace(/\D/g, "").length
    const found: typeof errors = {}
    if (!form.name.trim()) found.name = "Tell us who to ask for"
    if (!form.restaurantName.trim()) found.restaurantName = "Write the name of your restaurant"
    if (digits < 10 || digits > 15) found.phone = "Enter all 10 digits"
    if (!form.city.trim()) found.city = "Write your city"
    if (!consent) found.consent = "Tick this so that we may contact you"
    setErrors(found)
    setProblem(null)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await api.leads.create({
        name: form.name.trim(), restaurantName: form.restaurantName.trim(), city: form.city.trim(), phone: form.phone.trim(), tableCount,
        // so the team knows what the visitor asked about (free text; never used for pricing)
        notes: [enterprise ? "Enterprise enquiry" : trial ? "Free-trial request" : "Demo request", intent?.plan, `Call: ${time.toLowerCase()}`].filter(Boolean).join(", "),
        consentAccepted: consent,
      })
      setDone(true)
    } catch (err) {
      setProblem(errMsg(err, "We could not send this. Check your internet and try again."))
    } finally {
      setBusy(false)
    }
  }

  const field = (id: Key, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`lead-${id}`} error={errors[id]}>
      <Input id={`lead-${id}`} value={form[id]} onChange={(e) => setForm({ ...form, [id]: e.target.value })} aria-invalid={!!errors[id]} {...props} />
    </Field>
  )

  return (
    <Dialog open={isOpen} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle>{done ? `Thank you, ${form.name.trim().split(" ")[0]}` : enterprise ? "Talk to us about Enterprise" : trial ? "Start 14 days free" : "Book a free demo"}</DialogTitle>
          <CloseButton onClick={onClose} />
        </div>
        {done ? (
          <>
            <DialogDescription>We will call {form.phone.trim()} {time === TIMES[0] ? "soon" : time.toLowerCase()} about {form.restaurantName.trim()}.</DialogDescription>
            <Button size="lg" className="mt-6 w-full" onClick={onClose}>Done</Button>
          </>
        ) : (
          <>
            <DialogDescription>{enterprise ? "Tell us about your outlets. We will call to plan your set-up and price." : trial ? "We set up your menu and QR codes with you on a call. No card needed." : "15 minutes on the phone. We show Pangat with your own menu."}</DialogDescription>
            <form noValidate onSubmit={submit} className="mt-5 space-y-4">
              {field("name", "Your name", { autoComplete: "name", maxLength: 150 })}
              {field("restaurantName", "Restaurant", { autoComplete: "organization", maxLength: 180 })}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {field("phone", "Phone", { type: "tel", autoComplete: "tel", maxLength: 30 })}
                {field("city", "City or area", { autoComplete: "address-level2", maxLength: 100 })}
                <Field label="Tables" htmlFor="lead-tables"><select id="lead-tables" value={tableCount} onChange={(e) => setTableCount(e.target.value)} className={selectClass}>{TABLES.map((t) => <option key={t} value={t}>{t.replace("-", " to ").replace("40+", "More than 40")}</option>)}</select></Field>
                <Field label="Best time to call" htmlFor="lead-time"><select id="lead-time" value={time} onChange={(e) => setTime(e.target.value)} className={selectClass}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></Field>
              </div>
              <div>
                <ConsentCheckbox checked={consent} onChange={setConsent} purpose="by Pangat to contact me about a demo" />
                {errors.consent && <p role="alert" className="mt-1.5 text-sm font-semibold leading-5 text-kokum">{errors.consent}</p>}
              </div>
              {problem && <Banner tone="stop">{problem}</Banner>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy && <Loader2 className="h-5 w-5 animate-spin" />} {busy ? "Sending…" : "Ask for a call"}</Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export const BookDemoModal = PilotModal

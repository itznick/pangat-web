import { useEffect, useRef, useState } from "react"
import { AlertCircle, ArrowLeft, Loader2, Mail, ShieldCheck, X } from "lucide-react"
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { ConsentCheckbox } from "@/features/legal/ConsentCheckbox"
import { useOnChange } from "@/hooks/useOnChange"
import { ApiError, api, errMsg } from "@/lib/api"
import { clearPass, isIndianMobile, loadPass, loadSentCode, mobileDigits, savePass, saveSentCode, type GuestPass } from "@/lib/guestPass"
import { cn } from "@/lib/utils"

interface VerifyGuestSheetProps {
  open: boolean
  onClose: () => void
  restaurantSlug: string
  restaurantName: string
  /** The guest already agreed to the Privacy Notice at checkout: do not ask twice */
  consentGiven?: boolean
  /** The order is on its way to the server after the code was accepted */
  placing?: boolean
  onVerified: (pass: GuestPass) => void
}

const RESEND_SECONDS = 60
const field = "w-full h-12 rounded-xl border bg-zinc-900 px-4 text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 transition-colors"
const fieldOk = "border-zinc-700 focus:border-emerald-500/70 focus:ring-emerald-500/40"
const fieldBad = "border-rose-500/80 bg-rose-950/10 focus:ring-rose-500/40"

/** After "Place order": who is ordering? The guest gives a mobile number and email, types the emailed code, and the order goes out. */
export function VerifyGuestSheet({ open, onClose, restaurantSlug, restaurantName, consentGiven = false, placing = false, onVerified }: VerifyGuestSheetProps) {
  const [step, setStep] = useState<"details" | "code">("details")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [consent, setConsent] = useState(false)
  const [code, setCode] = useState("")
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentAt, setSentAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const phoneRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)

  // Opening: carry on with a code that is still good (the page reloaded while the guest was in their mail app), else start from what we know
  useOnChange(open, (isOpen) => {
    if (!isOpen) return
    const sent = loadSentCode(restaurantSlug)
    const known = sent ?? loadPass(restaurantSlug)
    if (known) {
      setPhone(known.phone)
      setEmail(known.email)
    }
    setConsent(consentGiven || Boolean(sent))
    setStep(sent ? "code" : "details")
    setSentAt(sent?.sentAt ?? 0)
    setNow(Date.now())
    setCode("")
    setError(null)
    setTried(false)
  }, { runOnMount: true })

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => (step === "code" ? codeRef : phoneRef).current?.focus({ preventScroll: true }), 320) // after the sheet has slid in
    return () => clearTimeout(t)
  }, [open, step])

  const wait = Math.max(0, Math.ceil((sentAt + RESEND_SECONDS * 1000 - now) / 1000))
  useEffect(() => {
    if (!open || step !== "code" || wait === 0) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [open, step, wait])

  const cleanEmail = email.trim().toLowerCase()
  const phoneOk = isIndianMobile(phone)
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)
  const working = busy || placing
  const who = { restaurantSlug, phone, email: cleanEmail, consentAccepted: true }

  const send = async () => {
    setTried(true)
    if (!phoneOk || !emailOk || !consent || working) return
    setBusy(true)
    setError(null)
    try {
      await api.guest.requestCode(who)
      const at = Date.now()
      saveSentCode(restaurantSlug, { phone, email: cleanEmail, sentAt: at })
      setSentAt(at)
      setNow(at)
      setCode("")
      setStep("code")
    } catch (err) {
      setError(errMsg(err, "We could not send the code. Check your connection and try again."))
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (value: string) => {
    if (value.length !== 6 || working) return
    setBusy(true)
    setError(null)
    try {
      const proof = await api.guest.confirmCode({ ...who, code: value })
      const pass: GuestPass = { ...proof, phone, email: cleanEmail }
      savePass(restaurantSlug, pass)
      saveSentCode(restaurantSlug, null)
      onVerified(pass)
    } catch (err) {
      setError(errMsg(err, "We could not check the code. Check your connection and try again."))
      if (err instanceof ApiError && err.code === "CODE_WRONG") {
        setCode("")
        codeRef.current?.focus()
      }
    } finally {
      setBusy(false)
    }
  }

  const changeDetails = () => {
    saveSentCode(restaurantSlug, null)
    clearPass(restaurantSlug)
    setError(null)
    setStep("details")
  }

  return (
    <Drawer open={open} onClose={onClose} className="flex max-h-[94dvh] flex-col">
      <DrawerHeader className="shrink-0 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <DrawerTitle className="text-lg font-bold">{step === "code" ? "Enter the code" : "One quick check"}</DrawerTitle>
            <p className="mt-1 text-[13px] leading-snug text-zinc-400">
              {step === "code" ? (
                <>We emailed a 6-digit code to <span className="break-all font-semibold text-zinc-200">{cleanEmail}</span>. Your order goes to the kitchen as soon as you enter it.</>
              ) : (
                <>We’ll email you a code so {restaurantName || "the restaurant"} knows the order is really yours. You do this once per visit.</>
              )}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close and go back to checkout" className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200">
            <X className="h-4 w-4" />
          </button>
        </div>
      </DrawerHeader>

      <form
        className="flex min-h-0 flex-1 flex-col"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void (step === "code" ? confirm(code) : send())
        }}
      >
        <DrawerContent className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-3">
          {step === "details" ? (
            <>
              <div>
                <label htmlFor="vg-mobile" className="mb-1.5 block text-[13px] font-semibold text-zinc-300">Mobile number</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold text-zinc-400">+91</span>
                  <input ref={phoneRef} id="vg-mobile" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="10-digit number" value={phone} onChange={(e) => setPhone(mobileDigits(e.target.value))} aria-invalid={tried && !phoneOk} aria-describedby={tried && !phoneOk ? "vg-mobile-error" : undefined} className={cn(field, "pl-14", tried && !phoneOk ? fieldBad : fieldOk)} />
                </div>
                {tried && !phoneOk && <p id="vg-mobile-error" className="mt-1.5 text-xs text-rose-400">Enter your 10-digit mobile number.</p>}
              </div>
              <div>
                <label htmlFor="vg-email" className="mb-1.5 block text-[13px] font-semibold text-zinc-300">Email</label>
                <input id="vg-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={180} placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={tried && !emailOk} aria-describedby={tried && !emailOk ? "vg-email-error" : undefined} className={cn(field, tried && !emailOk ? fieldBad : fieldOk)} />
                {tried && !emailOk && <p id="vg-email-error" className="mt-1.5 text-xs text-rose-400">Enter an email address you can open now. The code goes there.</p>}
              </div>
              {!consentGiven && (
                <div className={cn("rounded-xl border p-3", tried && !consent ? "border-rose-500/50 bg-rose-950/30" : "border-zinc-800 bg-zinc-900/40")}>
                  <ConsentCheckbox checked={consent} onChange={setConsent} purpose="by this restaurant and Pangat only to confirm, prepare and bill this order" />
                  {tried && !consent && <p className="mt-1.5 text-xs text-rose-300">Please tick to continue. We need your agreement to use your details.</p>}
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="vg-code" className="sr-only">6-digit code from your email</label>
                <input
                  ref={codeRef}
                  id="vg-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={12}
                  value={code}
                  disabled={working}
                  placeholder="––––––"
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 6)
                    setCode(v)
                    if (v.length === 6) void confirm(v)
                  }}
                  aria-invalid={Boolean(error)}
                  className={cn(field, "h-16 pl-[calc(1rem+0.4em)] text-center font-mono text-3xl font-semibold tracking-[0.4em] disabled:opacity-60", error ? fieldBad : fieldOk)}
                />
              </div>
              <p className="text-[13px] leading-relaxed text-zinc-400">
                Nothing yet? It can take a minute. Check your spam folder too.{" "}
                {wait > 0 ? (
                  <span className="whitespace-nowrap text-zinc-500">New code in {wait}s</span>
                ) : (
                  <button type="button" onClick={() => void send()} disabled={working} className="min-h-10 font-semibold text-emerald-400 underline underline-offset-2 disabled:opacity-50">Send a new code</button>
                )}
              </p>
              <button type="button" onClick={changeDetails} disabled={working} className="-ml-1 inline-flex min-h-10 items-center gap-1.5 px-1 text-[13px] font-semibold text-zinc-300 hover:text-zinc-100 disabled:opacity-50">
                <ArrowLeft className="h-3.5 w-3.5" /> Change number or email
              </button>
            </>
          )}
        </DrawerContent>

        <DrawerFooter className="shrink-0 space-y-2.5 border-t border-zinc-800/80 pt-3 pb-6 sm:pb-4">
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-[13px] leading-snug text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span className="min-w-0 break-words">{error}</span>
            </p>
          )}
          <Button type="submit" disabled={working || (step === "code" && code.length !== 6)} className="h-13 w-full rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-500">
            {placing ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending your order…</>
            ) : busy ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {step === "code" ? "Checking…" : "Sending the code…"}</>
            ) : step === "code" ? (
              <><ShieldCheck className="mr-2 h-4 w-4" /> Confirm and send order</>
            ) : (
              <><Mail className="mr-2 h-4 w-4" /> Email me the code</>
            )}
          </Button>
          {step === "details" && <p className="text-center text-xs text-zinc-500">Your order has not been sent yet.</p>}
        </DrawerFooter>
      </form>
    </Drawer>
  )
}

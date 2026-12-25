import { ConsentCheckbox } from "@/features/legal/ConsentCheckbox"
import * as React from "react"
import { useModal } from "@/hooks/useModal"
import {
  X,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  Phone,
  Store,
  User,
  MapPin,
  LayoutGrid,
  Loader2,
  Clock,
} from "lucide-react"
import { api } from "@/lib/api"

import type { PilotIntent } from "./Pricing"

interface PilotModalProps {
  isOpen: boolean
  onClose: () => void
  /** Set when the visitor came from a plan card: an Enterprise enquiry reads differently from a free-trial request */
  intent?: PilotIntent
}

export function PilotModal({ isOpen, onClose, intent }: PilotModalProps) {
  const enterprise = intent?.kind === "enterprise"
  const [submitted, setSubmitted] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [toastVisible, setToastVisible] = React.useState(false)
  const [consent, setConsent] = React.useState(false)

  const [formData, setFormData] = React.useState({
    ownerName: "",
    restaurantName: "",
    city: "",
    phone: "",
    tableCount: "6-12 tables",
  })

  const modalRef = useModal(isOpen, onClose)

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const digits = formData.phone.replace(/\D/g, "").length
    if (digits < 10 || digits > 15) {
      setErrorMessage("Enter a phone number we can reach you on, with all 10 digits.")
      return
    }
    setSubmitting(true)
    setErrorMessage(null)

    try {
      await api.leads.create({
        name: formData.ownerName,
        restaurantName: formData.restaurantName,
        city: formData.city,
        phone: formData.phone,
        tableCount: formData.tableCount,
        // so the team knows what the visitor asked about (free text; never used for pricing)
        notes: intent ? `${enterprise ? "Enterprise enquiry" : "Free-trial request"}${intent.plan ? ` · ${intent.plan}` : ""}` : undefined,
        consentAccepted: consent,
      })

      setSubmitted(true)
      setToastVisible(true)
      setTimeout(() => setToastVisible(false), 5000)
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to submit demo request. Please check your network.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = () => {
    setSubmitted(false)
    setErrorMessage(null)
    onClose()
  }

  return (
    <div ref={modalRef} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }} role="dialog" aria-modal="true" aria-label="Book a free trial" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toastVisible && (
        <div className="fixed top-6 inset-x-4 mx-auto w-fit max-w-[calc(100vw-2rem)] z-[60] flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-white text-zinc-950 shadow-2xl animate-in slide-in-from-top duration-300">
          <Clock className="w-4 h-4 text-zinc-950 shrink-0" />
          <span className="text-xs sm:text-sm font-medium">
            Demo request received. Our team will connect within 4 hours.
          </span>
        </div>
      )}

      <div className="relative w-full max-w-lg rounded-3xl border border-white/[0.08] bg-zinc-950 text-white p-6 sm:p-9 shadow-2xl max-h-[92dvh] overflow-y-auto ring-1 ring-white/[0.04]">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        {!submitted ? (
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-300 mb-3 font-normal">
              <span>{enterprise ? "Enterprise enquiry" : "Based in Pune"}</span>
            </div>

            <h3 className="text-2xl font-bold tracking-tight text-white font-heading">
              {enterprise ? "Talk to us about Enterprise" : "Book your free trial"}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1 leading-relaxed">
              {enterprise ? "Tell us about your outlets and we will get in touch to plan your onboarding and pricing for more than five outlets." : "Tell us about your restaurant and we will help you set up your menu and QR codes and test the kitchen chime together."}
            </p>

            {errorMessage && (
              <div role="alert" className="mt-4 p-3 rounded-xl bg-red-950/40 border border-red-500/20 text-xs text-red-200">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-left">
              {/* Owner Name */}
              <div>
                <label htmlFor="pilot-ownerName" className="block text-xs font-medium text-zinc-300 mb-1">
                  Owner / Decision Maker Name
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                  <input id="pilot-ownerName" autoComplete="name"
                    type="text"
                    required
                    placeholder="e.g. Sagar Jadhav"
                    value={formData.ownerName}
                    onChange={(e) =>
                      setFormData({ ...formData, ownerName: e.target.value })
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-white/[0.08] bg-white/[0.03] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                  />
                </div>
              </div>

              {/* Restaurant Name */}
              <div>
                <label htmlFor="pilot-restaurantName" className="block text-xs font-medium text-zinc-300 mb-1">
                  Restaurant / Cafe Name
                </label>
                <div className="relative">
                  <Store className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                  <input id="pilot-restaurantName" autoComplete="organization"
                    type="text"
                    required
                    placeholder="e.g. Pangat Misal & Cafe"
                    value={formData.restaurantName}
                    onChange={(e) =>
                      setFormData({ ...formData, restaurantName: e.target.value })
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-white/[0.08] bg-white/[0.03] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                  />
                </div>
              </div>

              {/* WhatsApp Number */}
              <div>
                <label htmlFor="pilot-phone" className="block text-xs font-medium text-zinc-300 mb-1">
                  WhatsApp Contact Number
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                  <input id="pilot-phone" autoComplete="tel"
                    type="tel"
                    required
                    placeholder="+91 98900 12345"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-white/[0.08] bg-white/[0.03] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* City / Area */}
                <div>
                  <label htmlFor="pilot-city" className="block text-xs font-medium text-zinc-300 mb-1">
                    City / Area
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                    <input id="pilot-city" autoComplete="address-level2"
                      type="text"
                      required
                      placeholder="e.g. Hinjawadi, Pune"
                      value={formData.city}
                      onChange={(e) =>
                        setFormData({ ...formData, city: e.target.value })
                      }
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-white/[0.08] bg-white/[0.03] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                    />
                  </div>
                </div>

                {/* Daily Table Count */}
                <div>
                  <label htmlFor="pilot-tableCount" className="block text-xs font-medium text-zinc-300 mb-1">
                    Daily Table Count
                  </label>
                  <div className="relative">
                    <LayoutGrid className="absolute left-3 top-3 w-4 h-4 text-zinc-500" />
                    <select id="pilot-tableCount"
                      value={formData.tableCount}
                      onChange={(e) =>
                        setFormData({ ...formData, tableCount: e.target.value })
                      }
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-white/[0.08] bg-zinc-900 text-white focus:outline-none focus:ring-1 focus:ring-white/30 cursor-pointer"
                    >
                      <option value="6-12 tables">6 - 12 tables</option>
                      <option value="13-24 tables">13 - 24 tables</option>
                      <option value="25-40 tables">25 - 40 tables</option>
                      <option value="40+ tables">40+ tables</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Guarantees */}
              <div className="pt-2 text-xs text-zinc-400 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>14-day free trial · No hardware purchase</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>No credit card needed to start</span>
                </div>
              </div>

              <ConsentCheckbox checked={consent} onChange={setConsent} purpose="by Pangat to contact me about a demo" />

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || !consent}
                  className="w-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm rounded-full py-3.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 shadow-lg transition-all duration-200 active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <span>Book free trial</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="py-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-white/[0.08] text-white flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            </div>

            <h3 className="text-2xl font-bold text-white font-heading">
              Demo Request Received
            </h3>

            <p className="text-sm text-zinc-400 max-w-sm mx-auto leading-relaxed">
              Our team aims to connect within <strong className="text-white">4 hours</strong> via WhatsApp to schedule your personalized live demo for{" "}
              <strong className="text-zinc-200">
                {formData.restaurantName || "your restaurant"}
              </strong>.
            </p>

            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-xs text-left space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-400">Owner:</span>
                <span className="text-zinc-200 font-medium">{formData.ownerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">WhatsApp Contact:</span>
                <span className="text-zinc-200 font-medium">{formData.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">City / Area:</span>
                <span className="text-zinc-200">{formData.city}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Daily Table Count:</span>
                <span className="text-zinc-200 font-medium">{formData.tableCount}</span>
              </div>
            </div>

            <button
              onClick={handleReset}
              className="w-full py-3 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export const BookDemoModal = PilotModal
export type BookDemoModalProps = PilotModalProps

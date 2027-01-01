import * as React from "react"
import { Loader2 } from "lucide-react"
import { api, errMsg, type BillingProfile } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { selectClass } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { toast } from "@/components/ui/toast"
import { Field, Input } from "@/features/admin/settings/parts"

/** GST state / UT codes (the first two digits of a GSTIN). */
export const GST_STATES: [string, string][] = [
  ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"],
  ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"],
  ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"],
  ["23", "Madhya Pradesh"], ["24", "Gujarat"], ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"],
  ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman & Nicobar Islands"], ["36", "Telangana"],
  ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other Territory"], ["99", "Centre Jurisdiction"],
]

/**
 * The details Pangat's own tax invoices are addressed to. They decide the place of supply (CGST+SGST in the same state as Pangat,
 * IGST otherwise). Only the owner can change them. This is not the outlet's own GSTIN used on the restaurant's customer bills.
 */
export function BillingProfileCard({ canEdit }: { canEdit: boolean }) {
  const [profile, setProfile] = React.useState<BillingProfile | null>(null)
  const [form, setForm] = React.useState({ legalName: "", address: "", stateCode: "", gstin: "" })
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)

  const apply = (p: BillingProfile) => {
    setProfile(p)
    setForm({ legalName: p.legalName ?? "", address: p.address ?? "", stateCode: p.stateCode ?? "", gstin: p.gstin ?? "" })
  }
  React.useEffect(() => {
    api.subscriptions.billingProfile().then(apply).catch(() => setErr("Could not load your invoice details."))
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      apply(await api.subscriptions.updateBillingProfile({ legalName: form.legalName, address: form.address, stateCode: form.stateCode, gstin: form.gstin.toUpperCase() }))
      toast.success("Invoice details saved")
    } catch (x) {
      setErr(errMsg(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-3xl bg-surface-low p-5 sm:p-6" aria-labelledby="invoice-details-heading">
      <h2 id="invoice-details-heading" className="font-heading text-xl font-semibold leading-[26px]">Details on your invoices</h2>
      <p className="mt-1 text-[15px] leading-[22px] text-ink-2">These go on the GST invoices Pangat sends you. Your state decides which kind of GST is shown.</p>
      {!profile && !err ? (
        <p role="status" className="mt-5 flex items-center gap-2 text-[15px] text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading…</p>
      ) : (
        <form onSubmit={save} className="mt-5 space-y-4">
          <Field label="Business name"><Input value={form.legalName} maxLength={200} disabled={!canEdit} onChange={(legalName) => setForm({ ...form, legalName })} /></Field>
          <Field label="Address"><textarea className="h-24 w-full resize-none" value={form.address} maxLength={500} disabled={!canEdit} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <Field label="State">
            <select className={selectClass} value={form.stateCode} disabled={!canEdit} onChange={(e) => setForm({ ...form, stateCode: e.target.value })}>
              <option value="">Not chosen</option>
              {GST_STATES.map(([c, n]) => <option key={c} value={c}>{c} {n}</option>)}
            </select>
          </Field>
          <Field label="GSTIN" optional><Input className="uppercase" value={form.gstin} maxLength={15} disabled={!canEdit} placeholder="27AAAAA0000A1Z5" onChange={(gstin) => setForm({ ...form, gstin })} /></Field>
          {err && <Banner tone="stop">{err}</Banner>}
          {canEdit
            ? <Button type="submit" variant="secondary" disabled={busy}>{busy && <Loader2 className="h-5 w-5 animate-spin" />} Save details</Button>
            : <p className="text-[15px] text-ink-2">Only the owner can change these.</p>}
        </form>
      )}
    </section>
  )
}

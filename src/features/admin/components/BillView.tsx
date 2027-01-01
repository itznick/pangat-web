import * as React from "react"
import { Loader2 } from "lucide-react"
import { Banner } from "@/components/ui/status"
import { api, errMsg, type BillDocument } from "@/lib/api"
import { Link } from "react-router"

/** CGST and SGST are each half the GST rate: 18 -> "9", 5 -> "2.5", 0.25 -> "0.125" (T-117) */
const halfRate = (rate: number) => String(Math.round((rate / 2) * 1000) / 1000)

const inr = (n: number) => `₹${n.toFixed(2)}`
// Outlet time (India) on every device, whatever time zone the tablet is set to (T-096)
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "")
const TYPE: Record<string, string> = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" }
const PAY: Record<string, string> = { UPI_INSTANT: "UPI", ONLINE: "Online (Razorpay)", PAY_AT_COUNTER: "Counter (cash/card)", COD: "Cash on delivery" }

/**
 * The tax invoice, exactly as stored when the bill was paid: number, GSTIN, FSSAI licence, CGST/SGST split, credit notes.
 * Everything inside `#bill-print` is what gets printed (see the print rules in index.css); the notices around it are not.
 */
export function BillView({ orderId, token, footer, showSetupHints = false }: { orderId: string; token?: string; footer?: string; showSetupHints?: boolean }) {
  const [bill, setBill] = React.useState<BillDocument | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let alive = true
    api.orders.bill(orderId, token).then((b) => alive && setBill(b)).catch((e) => alive && setError(errMsg(e)))
    return () => {
      alive = false
    }
  }, [orderId, token])

  if (error) return <Banner tone="stop" title="The bill could not be loaded" className="m-5">{error}</Banner>
  if (!bill) return <p className="flex items-center gap-2 p-6 text-base text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading the bill…</p>

  const r = bill.restaurant
  const missing = [!r.gstin && "GSTIN", !r.fssaiLicense && "FSSAI licence number"].filter(Boolean) as string[]
  const row = "flex justify-between gap-4"
  return (
    <div className="space-y-3 p-5">
      {showSetupHints && missing.length > 0 && (
        <Banner tone="care" title={`This bill has no ${missing.join(" or ")}`} className="print:hidden">
          The law asks for {missing.length > 1 ? "them" : "it"}. <Link to="/admin/settings?section=tax" className="font-semibold underline underline-offset-4">Add {missing.length > 1 ? "them" : "it"} in Settings</Link>
        </Banner>
      )}

      <div id="bill-print" className="mx-auto w-full max-w-[22rem] bg-white p-4 text-[13px] leading-snug text-black">
        <div className="text-center">
          <p className="text-[15px] font-bold">{r.name}</p>
          {r.branchArea && <p>{r.branchArea}</p>}
          {r.phone && <p>Ph: {r.phone}</p>}
          <p className="mt-1">{r.gstin ? `GSTIN: ${r.gstin}` : "GSTIN: not registered"}</p>
          {r.fssaiLicense && <p>FSSAI Lic. No.: {r.fssaiLicense}</p>}
          <p className="mt-2 text-sm font-bold">{bill.status === "ISSUED" ? "Tax invoice" : "Not paid yet. This is not a tax invoice."}</p>
        </div>

        <div className="mt-3 space-y-0.5 border-y border-dashed border-neutral-400 py-2">
          <div className={row}><span>Bill No.</span><span className="tabular-nums font-semibold">{bill.billNumber ?? "to be issued on payment"}</span></div>
          <div className={row}><span>Date</span><span>{when(bill.issuedAt ?? bill.order.createdAt)}</span></div>
          <div className={row}><span>{TYPE[bill.order.type] ?? bill.order.type}</span><span>{bill.order.type === "DINE_IN" ? `Table ${bill.order.table ?? "-"}` : bill.order.customerName ?? ""}</span></div>
          <div className={row}><span>Payment</span><span>{PAY[bill.payment.method] ?? bill.payment.method}</span></div>
        </div>

        <table className="mt-2 w-full">
          <thead><tr className="border-b border-neutral-300 text-left"><th className="py-1 font-semibold">Item</th><th className="py-1 text-right font-semibold">Qty</th><th className="py-1 text-right font-semibold">Rate</th><th className="py-1 text-right font-semibold">Amount</th></tr></thead>
          <tbody>
            {bill.items.map((i, idx) => (
              <tr key={idx} className="align-top">
                <td className="py-1 pr-2">{i.name}{i.modifiers.length > 0 && <span className="block text-xs text-neutral-600">+ {i.modifiers.join(", ")}</span>}</td>
                <td className="py-1 text-right tabular-nums">{i.quantity}</td>
                <td className="py-1 text-right tabular-nums">{i.unitPrice.toFixed(2)}</td>
                <td className="py-1 text-right tabular-nums">{i.amount.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-2 space-y-0.5 border-t border-dashed border-neutral-400 pt-2 tabular-nums">
          {bill.gstOnCharges ? (
            <>
              {/* Service charge and delivery fee are part of the taxable value, so they come before GST (T-097) */}
              <div className={row}><span>Items</span><span>{(bill.itemsTotal ?? 0).toFixed(2)}</span></div>
              {bill.serviceCharge > 0 && <div className={row}><span>Service charge (optional)</span><span>{bill.serviceCharge.toFixed(2)}</span></div>}
              {bill.deliveryFee > 0 && <div className={row}><span>Delivery fee</span><span>{bill.deliveryFee.toFixed(2)}</span></div>}
              <div className={row}><span>Taxable value (HSN/SAC {r.hsnSac})</span><span>{bill.taxableValue.toFixed(2)}</span></div>
              <div className={row}><span>CGST @ {halfRate(bill.gst.ratePercent)}%</span><span>{bill.gst.cgst.toFixed(2)}</span></div>
              <div className={row}><span>SGST @ {halfRate(bill.gst.ratePercent)}%</span><span>{bill.gst.sgst.toFixed(2)}</span></div>
            </>
          ) : (
            <>
              <div className={row}><span>Taxable value (HSN/SAC {r.hsnSac})</span><span>{bill.taxableValue.toFixed(2)}</span></div>
              <div className={row}><span>CGST @ {halfRate(bill.gst.ratePercent)}%</span><span>{bill.gst.cgst.toFixed(2)}</span></div>
              <div className={row}><span>SGST @ {halfRate(bill.gst.ratePercent)}%</span><span>{bill.gst.sgst.toFixed(2)}</span></div>
              {bill.serviceCharge > 0 && <div className={row}><span>Service charge (optional)</span><span>{bill.serviceCharge.toFixed(2)}</span></div>}
              {bill.deliveryFee > 0 && <div className={row}><span>Delivery fee</span><span>{bill.deliveryFee.toFixed(2)}</span></div>}
            </>
          )}
          <div className={`${row} border-t border-neutral-400 pt-1.5 text-[14px] font-bold`}><span>Total</span><span>{inr(bill.total)}</span></div>
        </div>

        {bill.creditNotes.length > 0 && (
          <div className="mt-3 border-t border-dashed border-neutral-400 pt-2">
            <p className="font-semibold">Credit notes</p>
            {bill.creditNotes.map((c) => (
              <div key={c.number} className="mt-0.5">
                <div className={row}><span><span className="tabular-nums">{c.number}</span>{c.reason ? `, ${c.reason}` : ""}</span><span className="tabular-nums">-{c.amount.toFixed(2)}</span></div>
                {/* the tax this credit note reverses (T-116); older credit notes carry no split */}
                {c.gst && c.taxableValue != null && (
                  <div className="pl-3 text-xs text-neutral-600 tabular-nums">Taxable {c.taxableValue.toFixed(2)}, CGST {c.gst.cgst.toFixed(2)}, SGST {c.gst.sgst.toFixed(2)}</div>
                )}
              </div>
            ))}
            <div className={`${row} mt-1 font-semibold`}><span>Net after refunds</span><span className="tabular-nums">{inr(bill.total - bill.refundedAmount)}</span></div>
          </div>
        )}

        {footer && <p className="mt-3 border-t border-dashed border-neutral-400 pt-2 text-center">{footer}</p>}
        <p className="mt-2 text-center text-xs text-neutral-600">This is a computer-generated invoice.</p>
      </div>
    </div>
  )
}

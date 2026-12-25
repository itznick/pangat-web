import { billTotals, fromPaise, linePaise, rupees, toPaise } from "@/lib/money"
import { useEffect, useRef, useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { ConsentCheckbox } from "@/features/legal/ConsentCheckbox"
import {
  X,
  Minus,
  Plus,
  Smartphone,
  IndianRupee,
  Receipt,
  Leaf,
  Drumstick,
  Zap,
  Store,
  AlertCircle,
  Wallet,
  Sparkles,
  Utensils,
  ShoppingBag,
  Bike,
  Loader2,
  MapPin,
  QrCode,
  ShieldCheck,
} from "lucide-react"
import { Drawer, DrawerHeader, DrawerTitle, DrawerContent, DrawerFooter } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { useCartStore, MAX_LINE_QTY } from "@/stores/useCartStore"
import { cn } from "@/lib/utils"
import { maskMobile, mobileDigits } from "@/lib/guestPass"
import type { PaymentMethod, OrderType, OutletOperations } from "@/types/domain"
import { needsLocation, resolveOps } from "@/features/admin/settings/operations"

/** What the guest chose at checkout */
export interface CheckoutRequest {
  mobile?: string
  paymentMethod: PaymentMethod
  orderType: OrderType
  tableNumber?: string
  customerName?: string
  deliveryAddress?: string
  deliveryInstructions?: string
  consentAccepted?: boolean
  addServiceCharge?: boolean
  /** The total on the button: the server refuses to charge more than this */
  expectedTotal?: number
}

interface CheckoutDrawerProps {
  open: boolean
  onClose: () => void
  tableId?: string
  isSubmitting?: boolean
  /** The phone is finding its position (outlets that only take orders on the premises) */
  isLocating?: boolean
  errorMessage?: string | null
  /** The outlet's operating rules: which order types and payment methods to offer */
  operations?: Partial<OutletOperations> | null
  /** The outlet's GST rate, so the bill shown matches what the server charges */
  gstPercentage?: number
  serviceChargePercentage?: number
  /** The guest's choice of the optional service charge. Held by the menu page so the cart pill shows the same total. */
  addServiceCharge?: boolean
  onAddServiceChargeChange?: (add: boolean) => void
  /** Ordering is paused or the outlet is closed: the order cannot be placed */
  orderingClosed?: boolean
  /** Table orders are accepted only from the QR code on the table: without one (`tableId`), dine-in is not offered */
  needsTableQr?: boolean
  /** The guest's table link stopped working (edited, or the card was replaced): nothing can be ordered through it, takeaway included */
  wrongTableLink?: boolean
  /** The server confirms the guest with a code after "Place order", and takes their mobile number there */
  verifiesGuest?: boolean
  /** The guest who already confirmed on this phone */
  guest?: { phone: string } | null
  onForgetGuest?: () => void
  onProceedToPay: (data: CheckoutRequest) => void
}

export function CheckoutDrawer({
  open,
  onClose,
  tableId,
  isSubmitting = false,
  isLocating = false,
  errorMessage = null,
  operations = null,
  gstPercentage = 5,
  serviceChargePercentage = 0,
  addServiceCharge = false,
  onAddServiceChargeChange,
  orderingClosed = false,
  needsTableQr = false,
  wrongTableLink = false,
  verifiesGuest = false,
  guest = null,
  onForgetGuest,
  onProceedToPay,
}: CheckoutDrawerProps) {
  const ops = resolveOps(operations)
  const [orderType, setOrderType] = useState<OrderType>(tableId ? "DINE_IN" : "TAKEAWAY")
  const [tableNumber, setTableNumber] = useState(tableId || "")
  const [customerName, setCustomerName] = useState("")
  const [deliveryAddress, setDeliveryAddress] = useState("")
  const [deliveryInstructions, setDeliveryInstructions] = useState("")
  const [mobile, setMobile] = useState("")
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI_INSTANT")
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false)
  const [consent, setConsent] = useState(false)
  // The service charge is optional and off until the guest chooses it (CCPA guidelines, 4 July 2022)
  const setAddServiceCharge = (v: boolean) => onAddServiceChargeChange?.(v)
  const offersServiceCharge = Number(serviceChargePercentage) > 0

  // scanning a table QR puts the guest at that table
  useOnChange(tableId, (id) => {
    if (id) {
      setTableNumber(id)
      setOrderType("DINE_IN")
    } else {
      setTableNumber("") // the scanned table turned out not to exist: never leave its number filled in
    }
  }, { runOnMount: true })

  // A guest who scanned a table QR is sitting in the restaurant: delivery is not offered there (T-049)
  const atTable = Boolean(tableId && !/^takeaway$/i.test(tableId))
  const typeAllowed = (t: OrderType) => !wrongTableLink && (t === "DINE_IN" ? ops.orderTypes.dineIn && !(needsTableQr && !tableId) : t === "TAKEAWAY" ? ops.orderTypes.takeaway : ops.orderTypes.delivery && !atTable)
  const payAllowed = (m: PaymentMethod, t: OrderType) =>
    m === "UPI_INSTANT" ? ops.payments.upi : m === "ONLINE" ? ops.payments.online : m === "COD" ? ops.payments.cod && t === "DELIVERY" : ops.payments.payAtCounter && t !== "DELIVERY"

  // if the outlet does not offer the chosen order type (or switches one off), move to one it does
  useOnChange(`${JSON.stringify(operations)}|${orderType}|${needsTableQr}|${tableId}`, () => {
    if (!typeAllowed(orderType)) {
      const next = (["DINE_IN", "TAKEAWAY", "DELIVERY"] as OrderType[]).find(typeAllowed)
      if (next) setOrderType(next)
    }
  }, { runOnMount: true })

  // same for the payment method: never leave the guest on a method this outlet or order type does not allow
  useOnChange(`${JSON.stringify(operations)}|${orderType}|${paymentMethod}`, () => {
    if (!payAllowed(paymentMethod, orderType)) {
      const next = (["UPI_INSTANT", "ONLINE", orderType === "DELIVERY" ? "COD" : "PAY_AT_COUNTER"] as PaymentMethod[]).find((m) => payAllowed(m, orderType))
      if (next) setPaymentMethod(next)
    }
  }, { runOnMount: true })

  const entries = useCartStore((s) => s.entries)
  const subtotal = useCartStore((s) => s.subtotal())
  const incrementItem = useCartStore((s) => s.incrementItem)
  const decrementItem = useCartStore((s) => s.decrementItem)

  // Shown from the outlet's own setting; the server charges exactly the same and rejects orders under the minimum
  const deliveryFee = orderType === "DELIVERY" ? Number(ops.delivery.feeRupees) || 0 : 0
  const deliveryMin = orderType === "DELIVERY" ? Number(ops.delivery.minOrderRupees) || 0 : 0
  const isMinOrderMet = subtotal >= deliveryMin
  // The whole bill in paise, as the server prices it: GST is on food + service charge + delivery fee (T-097)
  const bill = billTotals(toPaise(subtotal), gstPercentage, offersServiceCharge && addServiceCharge ? serviceChargePercentage : 0, deliveryFee)
  const gst = bill.gst
  const serviceCharge = bill.serviceCharge
  const finalTotal = bill.total

  // Mobile validation: mandatory only for DELIVERY; optional for DINE_IN and TAKEAWAY
  const cleanedPhone = mobile.replace(/\D/g, "")
  const isMobileValid =
    verifiesGuest ||
    (orderType === "DELIVERY"
      ? /^[6-9]\d{9}$/.test(cleanedPhone)
      : cleanedPhone.length === 0 || /^[6-9]\d{9}$/.test(cleanedPhone))

  const isTableValid = orderType !== "DINE_IN" || Boolean(tableId || tableNumber.trim())
  const isNameValid = orderType === "DINE_IN" || customerName.trim().length > 0
  const isAddressValid = orderType !== "DELIVERY" || deliveryAddress.trim().length > 0

  // A plain dine-in order by table collects nothing personal; as soon as a name, number or address is given, the guest must agree to the notice
  const collectsPersonalData = customerName.trim().length > 0 || (!verifiesGuest && cleanedPhone.length > 0) || (orderType === "DELIVERY" && deliveryAddress.trim().length > 0)
  const isConsentValid = !collectsPersonalData || consent

  // The table link stopped working, or this outlet only serves tables and the guest did not come through a table's QR code: say what to do
  // instead of a form that cannot work
  const scanToOrder = wrongTableLink || (!typeAllowed("DINE_IN") && !typeAllowed("TAKEAWAY") && !typeAllowed("DELIVERY") && ops.orderTypes.dineIn)

  const bodyRef = useRef<HTMLDivElement>(null)

  // Removing the last dish closes checkout instead of leaving an empty sheet with a disabled button
  useEffect(() => { if (open && entries.length === 0) onClose() }, [open, entries.length, onClose])

  // payment cards behave as one radio group: reachable and operable from the keyboard / screen readers too
  const radioProps = (m: PaymentMethod) => ({
    role: "radio" as const,
    tabIndex: 0,
    "aria-checked": paymentMethod === m,
    onClick: () => setPaymentMethod(m),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        setPaymentMethod(m)
      }
    },
  })

  const handleSubmit = () => {
    setHasAttemptedSubmit(true)
    if (!isMobileValid || !isNameValid || !isAddressValid || !isTableValid || !isConsentValid || !isMinOrderMet) {
      // the fields sit in a scrolling sheet: bring the first problem into view so the guest sees why nothing happened
      requestAnimationFrame(() => {
        const bad = bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-problem]')
        bad?.scrollIntoView({ block: "center", behavior: "smooth" })
        bad?.focus({ preventScroll: true })
      })
      return
    }

    onProceedToPay({
      mobile: verifiesGuest ? undefined : mobile.trim() || undefined,
      paymentMethod,
      orderType,
      tableNumber: orderType === "DINE_IN" ? (tableId || tableNumber.trim()) : undefined,
      customerName: customerName.trim() || undefined,
      deliveryAddress: orderType === "DELIVERY" ? deliveryAddress.trim() : undefined,
      deliveryInstructions: orderType === "DELIVERY" ? deliveryInstructions.trim() : undefined,
      consentAccepted: collectsPersonalData ? true : undefined,
      addServiceCharge: offersServiceCharge && addServiceCharge ? true : undefined,
      expectedTotal: finalTotal,
    })
  }

  return (
    <Drawer open={open} onClose={onClose} className="flex max-h-[94dvh] flex-col">
      <DrawerHeader className="shrink-0 border-b border-zinc-800/80 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <Receipt className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <DrawerTitle className="text-base font-bold text-zinc-100">Checkout & Order</DrawerTitle>
              <p className="text-[11px] text-zinc-500 font-medium">Check your items before you order</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </DrawerHeader>

      <DrawerContent ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-4 py-4 space-y-5 sm:space-y-6">
        {/* Order Type Selection */}
        <div className="space-y-2">
          {!wrongTableLink && <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            How would you like it?
          </span>}
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, (["DINE_IN", "TAKEAWAY", "DELIVERY"] as OrderType[]).filter(typeAllowed).length)}, minmax(0, 1fr))` }}>
            {typeAllowed("DINE_IN") && <button
              type="button"
              onClick={() => {
                setOrderType("DINE_IN");
                if (paymentMethod === "COD") setPaymentMethod("PAY_AT_COUNTER");
              }}
              className={cn(
                "p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all",
                orderType === "DINE_IN"
                  ? "bg-emerald-500/15 border-emerald-500 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              )}
            >
              <Utensils className="h-4 w-4" />
              <span>Dine-In</span>
            </button>}
            {typeAllowed("TAKEAWAY") && <button
              type="button"
              onClick={() => {
                setOrderType("TAKEAWAY");
                if (paymentMethod === "COD") setPaymentMethod("PAY_AT_COUNTER");
              }}
              className={cn(
                "p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all",
                orderType === "TAKEAWAY"
                  ? "bg-amber-500/15 border-amber-500 text-amber-300 ring-1 ring-amber-500/40"
                  : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              )}
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Takeaway</span>
            </button>}
            {typeAllowed("DELIVERY") && <button
              type="button"
              onClick={() => {
                setOrderType("DELIVERY");
                if (paymentMethod === "PAY_AT_COUNTER") setPaymentMethod("COD");
              }}
              className={cn(
                "p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all",
                orderType === "DELIVERY"
                  ? "bg-purple-500/15 border-purple-500 text-purple-300 ring-1 ring-purple-500/40"
                  : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
              )}
            >
              <Bike className="h-4 w-4" />
              <span>Delivery</span>
            </button>}
          </div>

          {(ops.orderTypes.dineIn || wrongTableLink) && !typeAllowed("DINE_IN") && (
            <p className="flex items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs leading-snug text-zinc-400">
              <QrCode className="mt-px h-4 w-4 shrink-0 text-emerald-400" />
              <span>Eating here? Scan the QR code on your table to order for it.</span>
            </p>
          )}
          {orderType === "DINE_IN" && typeAllowed("DINE_IN") && (
            tableId ? (
              <p className="text-[11px] text-zinc-400 bg-zinc-900/60 p-2 rounded-lg border border-zinc-800">
                Serving to Table: <span className="font-bold text-emerald-400">{tableId}</span>
              </p>
            ) : (
              <div className="space-y-1 bg-zinc-900/40 p-3 rounded-xl border border-zinc-800">
                <label htmlFor="co-table" className="text-xs font-semibold text-zinc-300 block">
                  Table Number <span className="text-rose-400">*</span>
                </label>
                <input
                  id="co-table"
                  type="text"
                  placeholder="e.g. T01 or 1"
                  value={tableNumber}
                  aria-invalid={hasAttemptedSubmit && !isTableValid}
                  onChange={(e) => setTableNumber(e.target.value)}
                  className={cn(
                    "w-full h-10 px-3 rounded-xl bg-zinc-900 border text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition-all",
                    hasAttemptedSubmit && !isTableValid
                      ? "border-rose-500/80 bg-rose-950/10"
                      : "border-zinc-700 focus:border-emerald-500/70"
                  )}
                />
                {hasAttemptedSubmit && !isTableValid && (
                  <p className="text-[11px] text-rose-400">Please enter your table number.</p>
                )}
              </div>
            )
          )}
        </div>

        {/* Customer details for Takeaway and Delivery */}
        {orderType !== "DINE_IN" && (
          <div className="space-y-3 bg-zinc-900/40 p-3.5 rounded-2xl border border-zinc-800/80">
            <div>
              <label htmlFor="co-name" className="text-xs font-semibold text-zinc-300 block mb-1">
                {orderType === "TAKEAWAY" ? "Pickup Customer Name *" : "Customer Name *"}
              </label>
              <input
                id="co-name"
                type="text"
                placeholder="e.g. Priya Sharma"
                value={customerName}
                aria-invalid={hasAttemptedSubmit && !isNameValid}
                autoComplete="name"
                onChange={(e) => setCustomerName(e.target.value)}
                className={cn(
                  "w-full h-10 px-3 rounded-xl bg-zinc-900 border text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition-all",
                  hasAttemptedSubmit && !isNameValid
                    ? "border-rose-500/80 bg-rose-950/10"
                    : "border-zinc-700 focus:border-emerald-500/70"
                )}
              />
            </div>

            {orderType === "DELIVERY" && (
              <>
                <div>
                  <label htmlFor="co-address" className="text-xs font-semibold text-zinc-300 block mb-1">
                    Delivery Address *
                  </label>
                  <textarea
                    id="co-address"
                    rows={2}
                    placeholder="Flat/House number, Building, Street, Landmark"
                    value={deliveryAddress}
                    aria-invalid={hasAttemptedSubmit && !isAddressValid}
                    autoComplete="street-address"
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    className={cn(
                      "w-full p-2.5 rounded-xl bg-zinc-900 border text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition-all resize-none",
                      hasAttemptedSubmit && !isAddressValid
                        ? "border-rose-500/80 bg-rose-950/10"
                        : "border-zinc-700 focus:border-emerald-500/70"
                    )}
                  />
                </div>
                <div>
                  <label htmlFor="co-notes" className="text-xs font-semibold text-zinc-300 block mb-1">
                    Delivery Instructions (Optional)
                  </label>
                  <input
                    id="co-notes"
                    type="text"
                    placeholder="e.g. Leave with security, gate code 1234"
                    value={deliveryInstructions}
                    onChange={(e) => setDeliveryInstructions(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/70"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* Cart Items List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400 px-0.5">
            <span>Items Ordered</span>
            <span className="text-zinc-500 font-medium">
              {entries.length} {entries.length === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="space-y-2.5">
            {entries.map((entry) => {
              return (
                <div
                  key={entry._localId}
                  className="flex items-start gap-2.5 sm:gap-3 p-2.5 rounded-xl bg-zinc-900/40 border border-zinc-800/60"
                >
                  {/* Dietary indicator */}
                  <div className="mt-0.5 flex-shrink-0">
                    {entry.isVeg ? (
                      <span className="inline-flex p-1 rounded-md bg-emerald-500/10 border border-emerald-500/20">
                        <Leaf className="h-3.5 w-3.5 text-emerald-500" />
                      </span>
                    ) : (
                      <span className="inline-flex p-1 rounded-md bg-rose-500/10 border border-rose-500/20">
                        <Drumstick className="h-3.5 w-3.5 text-rose-500" />
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-zinc-100 leading-snug break-words">{entry.name}</p>
                    {entry.selectedModifiers.length > 0 && (
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {entry.selectedModifiers.map((m) => m.name).join(", ")}
                      </p>
                    )}
                    {entry.notes && (
                      <p className="text-xs text-amber-400/90 mt-0.5 italic">"{entry.notes}"</p>
                    )}
                  </div>

                  {/* Quantity controls */}
                  <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      aria-label={`Remove one ${entry.name}`}
                      onClick={() => decrementItem(entry._localId)}
                      className="w-10 h-10 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center hover:bg-zinc-700 transition-colors touch-manipulation"
                    >
                      <Minus className="h-3 w-3 text-zinc-300" />
                    </button>
                    <span className="text-xs sm:text-sm font-bold text-zinc-100 w-5 sm:w-6 text-center tabular-nums">
                      {entry.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Add one more ${entry.name}`}
                      onClick={() => incrementItem(entry._localId)}
                      disabled={entry.quantity >= MAX_LINE_QTY}
                      className="w-10 h-10 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center hover:bg-zinc-700 transition-colors touch-manipulation"
                    >
                      <Plus className="h-3 w-3 text-zinc-300" />
                    </button>
                  </div>

                  <span className="text-xs sm:text-sm font-bold text-zinc-100 ml-1 min-w-[48px] sm:min-w-[54px] text-right">
                    ₹{rupees(fromPaise(linePaise(entry.price, entry.selectedModifiers.map((m) => m.price), entry.quantity)))}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Bill Breakdown Card */}
        <div className="bg-zinc-900/80 rounded-2xl p-4 border border-zinc-800 space-y-2.5 shadow-sm">
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400">Subtotal</span>
            <span className="text-zinc-200 font-medium">₹{Number(subtotal || 0).toFixed(2)}</span>
          </div>
          {offersServiceCharge && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
              <input
                type="checkbox"
                checked={addServiceCharge}
                onChange={(e) => setAddServiceCharge(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-500"
              />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2 text-sm">
                  <span className="text-zinc-300">Add {serviceChargePercentage}% service charge</span>
                  <span className={cn("font-medium tabular-nums", addServiceCharge ? "text-zinc-200" : "text-zinc-500")}>
                    ₹{Number(addServiceCharge ? serviceCharge : billTotals(toPaise(subtotal), 0, serviceChargePercentage).serviceCharge).toFixed(2)}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500">
                  Optional, and only added if you tick it. You can also remove it before you pay.
                </span>
              </span>
            </label>
          )}
          {orderType === "DELIVERY" && (
            <div className="flex justify-between text-sm">
              <span className="text-purple-300 flex items-center gap-1">
                <Bike className="h-3 w-3 text-purple-400" />
                Delivery Fee
              </span>
              <span className="text-purple-300 font-medium">₹{deliveryFee.toFixed(2)}</span>
            </div>
          )}
          {/* GST is charged on the food, the service charge and the delivery fee together, so it comes after them */}
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400 flex items-center gap-1">
              <IndianRupee className="h-3 w-3 text-zinc-500" />
              Taxes & GST ({gstPercentage}%)
            </span>
            <span className="text-zinc-200 font-medium">₹{Number(gst || 0).toFixed(2)}</span>
          </div>
          {orderType === "DELIVERY" && !isMinOrderMet && (
            <p role="alert" data-problem className="text-xs text-amber-300">
              The minimum order for delivery is ₹{deliveryMin.toFixed(2)}. Add ₹{(deliveryMin - subtotal).toFixed(2)} more or choose takeaway.
            </p>
          )}
          <Separator className="bg-zinc-800/90 my-1" />
          <div className="flex justify-between items-center pt-0.5">
            <div>
              <span className="text-sm font-bold text-zinc-100">Total Payable</span>
              <p className="text-[11px] text-zinc-500">Includes all applicable charges</p>
            </div>
            <span className="text-lg font-black text-emerald-400">₹{finalTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Payment Selector */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              Select Payment Method
            </span>
            <span className="text-[11px] text-zinc-500 font-medium">Choose preferred mode</span>
          </div>

          <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-1 gap-3.5">
            {/* Option 1: UPI Instant Pay */}
            {ops.payments.upi && (
            <div
              {...radioProps("UPI_INSTANT")}
              className={cn(
                "p-4 rounded-2xl border transition-all duration-200 cursor-pointer relative outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                paymentMethod === "UPI_INSTANT"
                  ? "bg-gradient-to-r from-emerald-950/40 to-zinc-900 border-emerald-500 ring-1 ring-emerald-500/50 shadow-lg shadow-emerald-950/50"
                  : "bg-zinc-900/50 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900/80"
              )}
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={cn(
                    "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all mt-0.5 flex-shrink-0",
                    paymentMethod === "UPI_INSTANT"
                      ? "border-emerald-400 bg-emerald-500"
                      : "border-zinc-600 bg-transparent"
                  )}
                >
                  {paymentMethod === "UPI_INSTANT" && (
                    <div className="w-2 h-2 rounded-full bg-black" />
                  )}
                </div>

                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center flex-shrink-0">
                  <Zap className="h-5 w-5 text-emerald-400" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                      UPI Instant Pay
                    </p>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex-shrink-0">
                      <Sparkles className="h-2.5 w-2.5" />
                      Recommended
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Opens your UPI app: Google Pay, PhonePe, Paytm, CRED or BHIM.
                  </p>
                </div>
              </div>
            </div>
            )}

            {/* Pay online (card / UPI / netbanking) into the restaurant's own Razorpay account */}
            {ops.payments.online && (
              <div
                role="radio"
                aria-checked={paymentMethod === "ONLINE"}
                tabIndex={0}
                onClick={() => setPaymentMethod("ONLINE")}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPaymentMethod("ONLINE") } }}
                className={cn(
                  "p-4 rounded-2xl border transition-all duration-200 cursor-pointer relative",
                  paymentMethod === "ONLINE"
                    ? "bg-gradient-to-r from-sky-950/40 to-zinc-900 border-sky-500 ring-1 ring-sky-500/50 shadow-lg shadow-sky-950/50"
                    : "bg-zinc-900/50 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900/80"
                )}
              >
                <div className="flex items-start gap-3.5">
                  <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all mt-0.5 flex-shrink-0", paymentMethod === "ONLINE" ? "border-sky-400 bg-sky-500" : "border-zinc-600 bg-transparent")}>
                    {paymentMethod === "ONLINE" && <div className="w-2 h-2 rounded-full bg-black" />}
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center flex-shrink-0">
                    <Wallet className="h-5 w-5 text-sky-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-zinc-100">Pay online</p>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">UPI, cards or netbanking, paid securely through Razorpay. Your order is marked paid automatically.</p>
                  </div>
                </div>
              </div>
            )}

            {/* Option 2: Pay at Counter OR Cash on Delivery (COD) depending on fulfillment */}
            {orderType === "DELIVERY" ? (ops.payments.cod && (
              <div
                {...radioProps("COD")}
                className={cn(
                  "p-4 rounded-2xl border transition-all duration-200 cursor-pointer relative outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                  paymentMethod === "COD"
                    ? "bg-gradient-to-r from-purple-950/40 to-zinc-900 border-purple-500 ring-1 ring-purple-500/50 shadow-lg shadow-purple-950/40"
                    : "bg-zinc-900/50 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900/80"
                )}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={cn(
                      "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all mt-0.5 flex-shrink-0",
                      paymentMethod === "COD"
                        ? "border-purple-400 bg-purple-500"
                        : "border-zinc-600 bg-transparent"
                    )}
                  >
                    {paymentMethod === "COD" && (
                      <div className="w-2 h-2 rounded-full bg-black" />
                    )}
                  </div>

                  <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center flex-shrink-0">
                    <Bike className="h-5 w-5 text-purple-400" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                        Cash on Delivery (COD)
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30 flex-shrink-0">
                        Doorstep Pay
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Pay via cash or UPI QR directly to the delivery partner upon arrival at your doorstep.
                    </p>
                  </div>
                </div>
              </div>
            )) : (ops.payments.payAtCounter && (
              <div
                {...radioProps("PAY_AT_COUNTER")}
                className={cn(
                  "p-4 rounded-2xl border transition-all duration-200 cursor-pointer relative outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                  paymentMethod === "PAY_AT_COUNTER"
                    ? "bg-gradient-to-r from-amber-950/30 to-zinc-900 border-amber-500 ring-1 ring-amber-500/50 shadow-lg shadow-amber-950/40"
                    : "bg-zinc-900/50 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900/80"
                )}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={cn(
                      "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all mt-0.5 flex-shrink-0",
                      paymentMethod === "PAY_AT_COUNTER"
                        ? "border-amber-400 bg-amber-500"
                        : "border-zinc-600 bg-transparent"
                    )}
                  >
                    {paymentMethod === "PAY_AT_COUNTER" && (
                      <div className="w-2 h-2 rounded-full bg-black" />
                    )}
                  </div>

                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0">
                    <Store className="h-5 w-5 text-amber-400" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                        Pay at Counter
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex-shrink-0">
                        Cash / Card
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Your order goes to the kitchen right away. Pay at the counter by cash, card or QR.
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Who is ordering: confirmed with a code after "Place order", so there is nothing to type here */}
        {verifiesGuest && guest && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 py-1.5 pl-3.5 pr-1.5">
            <p className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Ordering as <span className="font-semibold tabular-nums text-zinc-100">{maskMobile(guest.phone)}</span></span>
            </p>
            <button type="button" onClick={onForgetGuest} className="min-h-10 shrink-0 rounded-lg px-3 text-[13px] font-semibold text-emerald-400 hover:bg-zinc-800">Not you?</button>
          </div>
        )}

        {/* Mobile Number Input Section */}
        {!verifiesGuest && <div className="space-y-2 pt-1">
          <label htmlFor="co-mobile" className="flex flex-col gap-0.5 text-xs font-semibold text-zinc-300">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
              Mobile Number {orderType === "DELIVERY" ? <span className="text-rose-400">*</span> : <span className="text-zinc-500 font-normal">(Optional)</span>}
            </span>
            <span className="text-[11px] leading-snug text-zinc-500 font-normal pl-5">
              {orderType === "DELIVERY" ? "Required for delivery agent" : "Optional: only used if the restaurant needs to reach you about this order"}
              {" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 text-emerald-400 underline underline-offset-2">Privacy Notice</a>
            </span>
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-zinc-400">
              +91
            </span>
            <input
              type="tel"
              id="co-mobile"
              inputMode="numeric"
              placeholder="Enter 10-digit mobile number"
              value={mobile}
              aria-invalid={hasAttemptedSubmit && !isMobileValid}
              autoComplete="tel-national"
              onChange={(e) => setMobile(mobileDigits(e.target.value))}
              className={cn(
                "w-full h-12 pl-13 pr-4 rounded-xl bg-zinc-900 border text-sm text-zinc-100 placeholder:text-zinc-500 font-medium tracking-wide focus:outline-none transition-all",
                hasAttemptedSubmit && !isMobileValid
                  ? "border-rose-500/80 focus:ring-1 focus:ring-rose-500/40 bg-rose-950/10"
                  : "border-zinc-700 focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/40"
              )}
            />
          </div>

          {hasAttemptedSubmit && !isMobileValid && (
            <p className="flex items-center gap-1.5 text-xs text-rose-400 mt-1 px-1">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
              {orderType === "DELIVERY"
                ? "Please enter a valid 10-digit mobile number for delivery."
                : "Please enter a valid 10-digit mobile number or leave blank."}
            </p>
          )}
        </div>}

        {collectsPersonalData && (
          <div aria-invalid={hasAttemptedSubmit && !isConsentValid} tabIndex={-1} className={cn("rounded-xl border p-3", hasAttemptedSubmit && !isConsentValid ? "border-rose-500/50 bg-rose-950/30" : "border-zinc-800 bg-zinc-900/40")}>
            <ConsentCheckbox checked={consent} onChange={setConsent} purpose="by this restaurant and Pangat only to prepare, deliver and bill this order" />
            {hasAttemptedSubmit && !isConsentValid && <p className="mt-1.5 text-[11px] text-rose-300">Please tick to continue. We need your agreement to use your details.</p>}
          </div>
        )}

      </DrawerContent>

      <DrawerFooter className="shrink-0 space-y-2.5 border-t border-zinc-800/80 pt-3 pb-6 sm:pb-4">
        {errorMessage && (
          <div role="alert" className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/50 flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold text-rose-200">Your order was not placed</p>
              <p className="mt-0.5 text-rose-300/90 break-words">{errorMessage}</p>
            </div>
          </div>
        )}
        {needsLocation(operations, orderType) && !orderingClosed && !errorMessage && (
          <p className="flex items-start gap-2 text-[11px] leading-snug text-zinc-400">
            <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>This restaurant takes orders from guests who are there. Your phone will ask to share your location; we use it once to check and don’t keep it.</span>
          </p>
        )}
        <Button
          className={cn(
            "w-full h-12 sm:h-13 text-xs sm:text-sm font-bold rounded-xl min-h-[44px] touch-manipulation",
            paymentMethod === "UPI_INSTANT"
              ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-xl shadow-emerald-600/30 border border-emerald-500/50"
              : paymentMethod === "ONLINE"
              ? "bg-gradient-to-r from-sky-600 to-sky-500 hover:from-sky-500 hover:to-sky-400 text-white shadow-xl shadow-sky-600/30 border border-sky-500/50"
              : paymentMethod === "COD"
              ? "bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 text-white shadow-xl shadow-purple-600/30 border border-purple-500/50"
              : "bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-black shadow-xl shadow-amber-600/30 border border-amber-500/50",
            "whitespace-normal leading-tight text-center transition-all duration-200 active:scale-[0.98]"
          )}
          onClick={handleSubmit}
          disabled={entries.length === 0 || isSubmitting || orderingClosed || scanToOrder}
        >
          {orderingClosed ? (
            "Ordering is paused right now"
          ) : scanToOrder ? (
            "Scan your table’s QR code to order"
          ) : isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              {isLocating ? "Checking you’re at the restaurant…" : "Placing your order…"}
            </>
          ) : paymentMethod === "UPI_INSTANT" ? (
            <>
              <Zap className="h-4 w-4 mr-1.5" />
              Proceed to UPI Pay • ₹{finalTotal.toFixed(2)}
            </>
          ) : paymentMethod === "ONLINE" ? (
            <>
              <Wallet className="h-4 w-4 mr-1.5" />
              Place order & pay online • ₹{finalTotal.toFixed(2)}
            </>
          ) : paymentMethod === "COD" ? (
            <>
              <Bike className="h-4 w-4 mr-1.5" />
              Place delivery order (cash) • ₹{finalTotal.toFixed(2)}
            </>
          ) : (
            <>
              <Store className="h-4 w-4 mr-1.5" />
              Place order • ₹{finalTotal.toFixed(2)}
            </>
          )}
        </Button>
      </DrawerFooter>
    </Drawer>
  )
}

import { billTotals, fromPaise, linePaise, rupees, toPaise } from "@/lib/money"
import { useEffect, useRef, useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { ConsentCheckbox } from "@/features/legal/ConsentCheckbox"
import { AlertCircle, Bike, Loader2, MapPin, Plus, QrCode, ShieldCheck, ShoppingBag, Utensils } from "lucide-react"
import { DishPlate } from "@/components/food/DishPlate"
import { VegMark } from "@/components/food/VegMark"
import { Banner } from "@/components/ui/status"
import { ChoiceMark, choiceRow } from "@/components/ui/choice"
import { CloseButton } from "@/components/ui/close-button"
import { Stepper } from "@/components/ui/stepper"
import { Drawer, DrawerHeader, DrawerTitle, DrawerContent, DrawerFooter } from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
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

  const offeredTypes = (["DINE_IN", "TAKEAWAY", "DELIVERY"] as OrderType[]).filter(typeAllowed)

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
      <DrawerHeader className="shrink-0 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <DrawerTitle>Your order</DrawerTitle>
            <p className="text-[15px] leading-5 text-ink-2">{orderType === "DINE_IN" ? (tableId ? `Table ${tableId}` : "Eating here") : orderType === "TAKEAWAY" ? "Takeaway. Collect at the counter" : "Delivery"}</p>
          </div>
          <CloseButton onClick={onClose} label="Close checkout" />
        </div>
      </DrawerHeader>

      <DrawerContent ref={bodyRef} className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain px-4 pb-5 pt-1 sm:px-5">
        {/* The food */}
        <section aria-label="Your food" className="divide-y divide-line">
          {entries.map((entry) => (
            <div key={entry._localId} className="flex gap-3 py-3 first:pt-0">
              <DishPlate name={entry.name} className="h-14 w-14" />
              <div className="min-w-0 flex-1">
                <p className="break-words text-base font-semibold leading-[22px]">
                  <VegMark veg={entry.isVeg} className="mr-1.5 inline-block h-3.5 w-3.5 align-[-1px]" />
                  {entry.name}
                </p>
                {entry.selectedModifiers.length > 0 && <p className="text-[15px] leading-5 text-ink-2">{entry.selectedModifiers.map((m) => m.name).join(", ")}</p>}
                {entry.notes && <p className="break-words text-[15px] leading-5 text-ink-2">Note: {entry.notes}</p>}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base font-semibold tabular-nums">₹{rupees(fromPaise(linePaise(entry.price, entry.selectedModifiers.map((m) => m.price), entry.quantity)))}</span>
                  <Stepper
                    value={entry.quantity}
                    onLess={() => decrementItem(entry._localId)}
                    onMore={() => incrementItem(entry._localId)}
                    moreDisabled={entry.quantity >= MAX_LINE_QTY}
                    lessLabel={`Remove one ${entry.name}`}
                    moreLabel={`Add one more ${entry.name}`}
                  />
                </div>
              </div>
            </div>
          ))}
          <div className="pt-2">
            <Button type="button" variant="ghost" onClick={onClose} className="-ml-3 px-3"><Plus className="h-[18px] w-[18px]" /> Add something else</Button>
          </div>
        </section>

        {/* Where it goes */}
        <section className="space-y-3">
          {offeredTypes.length > 1 && (
            <>
              <h3 className={HEAD}>How would you like it?</h3>
              <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${offeredTypes.length}, minmax(0, 1fr))` }}>
                {offeredTypes.map((type) => {
                  const { label, icon: Icon } = ORDER_TYPES[type]
                  const on = orderType === type
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setOrderType(type)
                        if (type !== "DELIVERY" && paymentMethod === "COD") setPaymentMethod("PAY_AT_COUNTER")
                        if (type === "DELIVERY" && paymentMethod === "PAY_AT_COUNTER") setPaymentMethod("COD")
                      }}
                      className={cn("flex min-h-16 flex-col items-center justify-center gap-1 px-2 text-[15px] font-semibold transition-[border-radius,background-color] duration-200", on ? "rounded-[28px] bg-mist text-on-mist" : "rounded-[14px] bg-surface-high text-ink")}
                    >
                      <Icon className="h-5 w-5" />
                      {label}
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {(ops.orderTypes.dineIn || wrongTableLink) && !typeAllowed("DINE_IN") && (
            <Banner tone={scanToOrder ? "turn" : "quiet"} icon={QrCode}>Eating here? Scan the QR code on your table to order for it.</Banner>
          )}
          {orderType === "DINE_IN" && typeAllowed("DINE_IN") && !tableId && (
            <Field id="co-table" label="Table number" error={hasAttemptedSubmit && !isTableValid ? "Enter the number shown on your table." : undefined}>
              <input id="co-table" type="text" placeholder="T01" value={tableNumber} aria-invalid={hasAttemptedSubmit && !isTableValid} onChange={(e) => setTableNumber(e.target.value)} className={inputClass(hasAttemptedSubmit && !isTableValid)} />
            </Field>
          )}
        </section>

        {/* Customer details for Takeaway and Delivery */}
        {orderType !== "DINE_IN" && typeAllowed(orderType) && (
          <section className="space-y-4">
            <h3 className={HEAD}>{orderType === "TAKEAWAY" ? "Who is collecting?" : "Where should it go?"}</h3>
            <Field id="co-name" label="Name" error={hasAttemptedSubmit && !isNameValid ? (orderType === "TAKEAWAY" ? "Tell us who will collect it." : "Tell us who it is for.") : undefined}>
              <input id="co-name" type="text" value={customerName} aria-invalid={hasAttemptedSubmit && !isNameValid} autoComplete="name" onChange={(e) => setCustomerName(e.target.value)} className={inputClass(hasAttemptedSubmit && !isNameValid)} />
            </Field>
            {orderType === "DELIVERY" && (
              <>
                <Field id="co-address" label="Address" error={hasAttemptedSubmit && !isAddressValid ? "Enter the full address." : undefined}>
                  <textarea id="co-address" rows={2} placeholder="Flat or house number, building, street, landmark" value={deliveryAddress} aria-invalid={hasAttemptedSubmit && !isAddressValid} autoComplete="street-address" onChange={(e) => setDeliveryAddress(e.target.value)} className={cn(inputClass(hasAttemptedSubmit && !isAddressValid), "h-auto resize-none py-3")} />
                </Field>
                <Field id="co-notes" label="Help the rider find you" optional>
                  <input id="co-notes" type="text" placeholder="Leave with security, gate code 1234" value={deliveryInstructions} onChange={(e) => setDeliveryInstructions(e.target.value)} className={inputClass(false)} />
                </Field>
              </>
            )}
          </section>
        )}

        {/* How to pay */}
        <section className="space-y-3">
          <h3 className={HEAD}>How will you pay?</h3>
          <div role="radiogroup" aria-label="Payment method" className="space-y-2">
            {ops.payments.upi && <PayOption {...radioProps("UPI_INSTANT")} on={paymentMethod === "UPI_INSTANT"} title="UPI" line="Google Pay, PhonePe, Paytm or any UPI app" />}
            {ops.payments.online && (
              <PayOption {...radioProps("ONLINE")} on={paymentMethod === "ONLINE"} title="Pay online" line="UPI, card or netbanking. Safe payment by Razorpay" />
            )}
            {orderType === "DELIVERY"
              ? ops.payments.cod && <PayOption {...radioProps("COD")} on={paymentMethod === "COD"} title="Cash on delivery" line="Pay the rider by cash or UPI" />
              : ops.payments.payAtCounter && <PayOption {...radioProps("PAY_AT_COUNTER")} on={paymentMethod === "PAY_AT_COUNTER"} title="Pay at counter" line="Cash, card or QR, before you leave" />}
          </div>
        </section>

        {/* The bill */}
        <section aria-label="Bill" className="space-y-2 text-base">
          <BillLine label="Food" amount={subtotal} />
          {offersServiceCharge && (
            <label className={choiceRow(addServiceCharge)}>
              <input type="checkbox" checked={addServiceCharge} onChange={(e) => setAddServiceCharge(e.target.checked)} className="h-5 w-5 shrink-0 accent-leaf" />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2">
                  <span>Add {serviceChargePercentage}% service charge</span>
                  <span className="tabular-nums">₹{Number(addServiceCharge ? serviceCharge : billTotals(toPaise(subtotal), 0, serviceChargePercentage).serviceCharge).toFixed(2)}</span>
                </span>
                <span className="block text-sm leading-5">Your choice. You can also remove it before you pay.</span>
              </span>
            </label>
          )}
          {orderType === "DELIVERY" && <BillLine label="Delivery" amount={deliveryFee} />}
          {/* GST is charged on the food, the service charge and the delivery fee together, so it comes after them */}
          <BillLine label={`GST (${gstPercentage}%)`} amount={gst} />
          {orderType === "DELIVERY" && !isMinOrderMet && (
            <Banner role="alert" data-problem tone="care">The minimum order for delivery is ₹{deliveryMin.toFixed(2)}. Add ₹{(deliveryMin - subtotal).toFixed(2)} more, or choose takeaway.</Banner>
          )}
          <div className="flex items-baseline justify-between border-t border-line pt-2.5 font-heading text-xl font-semibold tabular-nums">
            <span>Total</span>
            <span>₹{finalTotal.toFixed(2)}</span>
          </div>
        </section>

        {/* Who is ordering: confirmed with a code after "Place order", so there is nothing to type here */}
        {verifiesGuest && guest && (
          <div className="flex items-center justify-between gap-3 rounded-full bg-surface-mid py-1 pl-5 pr-1.5">
            <p className="flex min-w-0 items-center gap-2 text-[15px]">
              <ShieldCheck className="h-5 w-5 shrink-0 text-leaf" />
              <span>Ordering as <span className="font-semibold tabular-nums">{maskMobile(guest.phone)}</span></span>
            </p>
            <Button type="button" variant="ghost" onClick={onForgetGuest} className="shrink-0 px-3">Not you?</Button>
          </div>
        )}

        {!verifiesGuest && (
          <Field
            id="co-mobile"
            label="Mobile number"
            optional={orderType !== "DELIVERY"}
            hint={<>{orderType === "DELIVERY" ? "The rider may call you on it." : "Only used if the restaurant needs to reach you about this order."}{" "}<a href="/privacy" target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-leaf underline underline-offset-2">Privacy Notice</a></>}
            error={hasAttemptedSubmit && !isMobileValid ? (orderType === "DELIVERY" ? "Enter your 10-digit mobile number." : "Enter a 10-digit mobile number, or leave it empty.") : undefined}
          >
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold text-ink-2">+91</span>
              <input type="tel" id="co-mobile" inputMode="numeric" placeholder="10-digit number" value={mobile} aria-invalid={hasAttemptedSubmit && !isMobileValid} autoComplete="tel-national" onChange={(e) => setMobile(mobileDigits(e.target.value))} className={cn(inputClass(hasAttemptedSubmit && !isMobileValid), "pl-14")} />
            </div>
          </Field>
        )}

        {collectsPersonalData && (
          <div aria-invalid={hasAttemptedSubmit && !isConsentValid} tabIndex={-1} className={cn("rounded-[20px] p-4", hasAttemptedSubmit && !isConsentValid ? "bg-kokum-soft text-on-kokum-soft" : consent ? "bg-mist" : "bg-surface-high")}>
            <ConsentCheckbox checked={consent} onChange={setConsent} purpose="by this restaurant and Pangat only to prepare, deliver and bill this order" />
            {hasAttemptedSubmit && !isConsentValid && <p className="mt-1.5 text-sm font-semibold">Please tick to continue. We need your agreement to use your details.</p>}
          </div>
        )}
      </DrawerContent>

      <DrawerFooter className="shrink-0 space-y-2.5 px-4 pb-6 sm:px-5 sm:pb-5">
        {errorMessage && (
          <Banner tone="stop" title="Your order was not placed"><span className="break-words">{errorMessage}</span></Banner>
        )}
        {needsLocation(operations, orderType) && !orderingClosed && !errorMessage && (
          <p className="flex items-start gap-2 text-sm leading-5 text-ink-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-leaf" />
            <span>This restaurant takes orders from guests who are there. Your phone will ask to share your location; we use it once to check and don’t keep it.</span>
          </p>
        )}
        <Button size="lg" className="w-full touch-manipulation whitespace-normal text-center leading-tight" onClick={handleSubmit} disabled={entries.length === 0 || isSubmitting || orderingClosed || scanToOrder}>
          {orderingClosed ? (
            "Ordering is paused right now"
          ) : scanToOrder ? (
            "Scan your table’s QR code to order"
          ) : isSubmitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              {isLocating ? "Checking you’re at the restaurant…" : "Placing your order…"}
            </>
          ) : (
            `${paymentMethod === "ONLINE" ? "Place order and pay" : "Place order"}. ₹${finalTotal.toFixed(2)}`
          )}
        </Button>
      </DrawerFooter>
    </Drawer>
  )
}

const HEAD = "font-heading text-lg font-semibold leading-6"
const ORDER_TYPES: Record<OrderType, { label: string; icon: React.ElementType }> = {
  DINE_IN: { label: "Dine-in", icon: Utensils },
  TAKEAWAY: { label: "Takeaway", icon: ShoppingBag },
  DELIVERY: { label: "Delivery", icon: Bike },
}
const inputClass = (bad: boolean) => cn("h-14 w-full rounded-[14px] px-4 text-base text-ink placeholder:text-ink-2", bad && "ring-2 ring-inset ring-kokum")

function Field({ id, label, optional, hint, error, children }: { id: string; label: string; optional?: boolean; hint?: React.ReactNode; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold">{label}{optional && <span className="font-normal text-ink-2"> (optional)</span>}</label>
      {children}
      {error ? <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-kokum"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p> : hint ? <p className="mt-1 text-sm leading-5 text-ink-2">{hint}</p> : null}
    </div>
  )
}

function PayOption({ on, title, line, ...radio }: { on: boolean; title: string; line: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...radio} className={choiceRow(on)}>
      <ChoiceMark on={on} />
      <span className="min-w-0">
        <span className="block text-base font-semibold leading-[22px]">{title}</span>
        <span className="block text-sm leading-[18px]">{line}</span>
      </span>
    </div>
  )
}

function BillLine({ label, amount }: { label: string; amount: number }) {
  return <div className="flex justify-between gap-3"><span className="text-ink-2">{label}</span><span className="tabular-nums">₹{Number(amount || 0).toFixed(2)}</span></div>
}

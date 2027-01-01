import { useState, useEffect, useRef } from "react"
import { useNavigate } from "react-router"
import { ArrowLeft, BellRing, Bike, Check, ClipboardCheck, CookingPot, Copy, ExternalLink, House, Loader2, Package, Plus, QrCode, SearchX, ShoppingBag, Star, Utensils } from "lucide-react"
import { cn } from "@/lib/utils"
import { fromPaise, linePaise, rupees } from "@/lib/money"
import { useOrderTrackingStore } from "@/stores/useCartStore"
import { guestMenuPath } from "@/lib/tableLink"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { getSocket, joinOrderRoom } from "@/lib/socket"
import type { Order, OrderStatus } from "@/types/domain"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Banner, KnownStatus, PAYMENT_STATUS, ToneShape } from "@/components/ui/status"
import { Button } from "@/components/ui/button"
import { CloseButton } from "@/components/ui/close-button"
import { EmptyState } from "@/components/ui/empty"
import { Textarea } from "@/components/ui/textarea"
import { buildUpiUri, payeeOf } from "../upi"
import { PayOnlineCard } from "../PayOnlineCard"
import { QrCodeImage } from "@/components/ui/QrCodeImage"

interface OrderTrackingViewProps {
  restaurantSlug: string
  /** Only set for a table (dine-in) order */
  tableId?: string
  orderId?: string
  trackingToken?: string
}

const CARD = "rounded-3xl bg-surface-low p-5"
const HEAD = "font-heading text-xl font-semibold leading-[26px]"
const FEEDBACK_TAGS = [
  "Fast Service",
  "Piping Hot",
  "Great Ambience",
  "Authentic Taste",
  "Polite Staff",
]

interface Step { key: OrderStatus; label: string; icon: React.ElementType; title: string; line: string }
const RECEIVED: Step = { key: "RECEIVED", label: "Received", icon: ClipboardCheck, title: "Order received", line: "The kitchen has your order." }
const COOKING: Step = { key: "PREPARING", label: "Cooking", icon: CookingPot, title: "Being cooked", line: "The kitchen is making your food now." }
/** The plates an order passes, for each way of ordering */
const STEPS: Record<"DINE_IN" | "TAKEAWAY" | "DELIVERY", Step[]> = {
  DINE_IN: [RECEIVED, COOKING, { key: "READY", label: "Ready", icon: BellRing, title: "Your food is ready", line: "It is on its way to your table." }, { key: "COMPLETED", label: "Served", icon: Utensils, title: "Enjoy your meal", line: "Everything has been served." }],
  TAKEAWAY: [RECEIVED, COOKING, { key: "READY", label: "Ready", icon: ShoppingBag, title: "Ready to collect", line: "Show your token at the counter." }, { key: "COMPLETED", label: "Collected", icon: Check, title: "Collected", line: "Enjoy your meal." }],
  DELIVERY: [RECEIVED, COOKING, { key: "READY", label: "Packed", icon: Package, title: "Packed and ready", line: "It is waiting for the rider." }, { key: "DISPATCHED", label: "On its way", icon: Bike, title: "On its way", line: "The rider is coming to you." }, { key: "COMPLETED", label: "Delivered", icon: House, title: "Delivered", line: "Enjoy your meal." }],
}

export function OrderTrackingView({
  restaurantSlug,
  tableId,
  orderId,
  trackingToken,
}: OrderTrackingViewProps) {
  const order = useOrderTrackingStore((s) => s.order)
  const submitFeedback = useOrderTrackingStore((s) => s.submitFeedback)
  const navigate = useNavigate()

  // Local state for 1-tap feedback
  const [selectedRating, setSelectedRating] = useState<number>(0)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [feedbackComment, setFeedbackComment] = useState<string>("")
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(
    Boolean(order?.feedback)
  )
  const [showFeedbackSheet, setShowFeedbackSheet] = useState<boolean>(
    Boolean(order?.paymentStatus === "PAID" || order?.orderStatus === "COMPLETED")
  )
  const feedbackRef = useRef<HTMLDivElement>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [retryKey, setRetryKey] = useState(0)

  // Real-time socket updates and REST polling fallback for customer tracking
  useEffect(() => {
    const activeOrderId = order?.id || orderId
    const activeToken = order?.trackingToken || trackingToken
    if (!activeOrderId) return

    const fetchLatestOrder = async () => {
      try {
        const fresh = await api.orders.get(activeToken || activeOrderId, activeToken)
        if (fresh && fresh.id) {
          const isNewlyPaid = useOrderTrackingStore.getState().order?.paymentStatus !== "PAID" && fresh.paymentStatus === "PAID"
          if (isNewlyPaid) setShowFeedbackSheet(true)
          setLoadFailed(false)
          useOrderTrackingStore.setState((s) => {
            return {
              order: s.order
                ? {
                    ...s.order,
                    orderStatus: fresh.orderStatus,
                    paymentStatus: fresh.paymentStatus,
                    settledAt: fresh.settledAt || s.order.settledAt,
                    // the order created at checkout has no payee; the server adds it (or null) on every fetch
                    payee: fresh.payee ?? null,
                    // staff can change the items or the optional service charge before payment: always show the bill as it stands now
                    ...(Array.isArray(fresh.items) ? { items: fresh.items } : {}),
                    subtotal: fresh.subtotal ?? s.order.subtotal,
                    gstAmount: fresh.gstAmount ?? s.order.gstAmount,
                    serviceChargeAmount: fresh.serviceChargeAmount ?? s.order.serviceChargeAmount,
                    deliveryFee: fresh.deliveryFee ?? s.order.deliveryFee,
                    totalAmount: fresh.totalAmount ?? s.order.totalAmount,
                    refundAmount: fresh.refundAmount ?? s.order.refundAmount,
                    serviceChargeIncluded: fresh.serviceChargeIncluded,
                    serviceChargeOffered: fresh.serviceChargeOffered,
                    serviceChargeChangeable: fresh.serviceChargeChangeable,
                    onlinePayment: fresh.onlinePayment ?? { available: false },
                  }
                : fresh,
            }
          })
        }
      } catch {
        // Keep showing what we have; only say so when there is nothing to show yet (bad link, no network)
        if (!useOrderTrackingStore.getState().order) setLoadFailed(true)
      }
    }

    // 1. Initial fetch on mount / ID change
    fetchLatestOrder()

    // 2. Continuous 5s polling fallback while payment or order is pending
    const pollInterval = setInterval(() => {
      if (document.hidden) return
      const current = useOrderTrackingStore.getState().order
      // a cancelled order only changes while its refund is pending; a served one only until it is paid
      const settled =
        current?.orderStatus === "CANCELLED"
          ? current.paymentStatus !== "REFUND_PENDING" && current.paymentStatus !== "PENDING"
          : current?.orderStatus === "COMPLETED" && current.paymentStatus !== "PENDING"
      if (!settled) fetchLatestOrder()
    }, 5000)

    // 3. Re-sync on window focus / visibility change
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchLatestOrder()
      }
    }
    window.addEventListener("focus", fetchLatestOrder)
    document.addEventListener("visibilitychange", handleVisibility)

    joinOrderRoom(activeOrderId, activeToken)
    const socket = getSocket()

    const onStatus = ({ orderId: incomingId, status }: { orderId: string; status: OrderStatus }) => {
      if (incomingId === activeOrderId) {
        useOrderTrackingStore.setState((s) =>
          s.order ? { order: { ...s.order, orderStatus: status } } : s
        )
      }
    }

    const onPaid = ({
      orderId: incomingId,
      settledAt,
    }: {
      orderId: string
      settledAt?: string
    }) => {
      if (incomingId === activeOrderId) {
        useOrderTrackingStore.setState((s) =>
          s.order
            ? {
                order: {
                  ...s.order,
                  paymentStatus: "PAID",
                  settledAt: settledAt || new Date().toISOString(),
                },
              }
            : s
        )
        // Automatically trigger 1-Tap Feedback Sheet
        setShowFeedbackSheet(true)
        setTimeout(() => {
          feedbackRef.current?.scrollIntoView({ behavior: "smooth" })
        }, 300)
      }
    }

    socket.on("order:status", onStatus)
    socket.on("order:paid", onPaid)
    socket.on("connect", fetchLatestOrder)

    return () => {
      clearInterval(pollInterval)
      window.removeEventListener("focus", fetchLatestOrder)
      document.removeEventListener("visibilitychange", handleVisibility)
      socket.off("order:status", onStatus)
      socket.off("order:paid", onPaid)
      socket.off("connect", fetchLatestOrder)
    }
  }, [order?.id, order?.trackingToken, orderId, trackingToken, retryKey])

  const [showUpiModal, setShowUpiModal] = useState(false)
  const [copiedVpa, setCopiedVpa] = useState(false)

  // The destination comes from the server for THIS outlet and only once the owner has confirmed it; null means UPI is not available (no screen, QR, link or copy button)
  const payee = payeeOf(order)
  const vpa = payee?.vpa ?? ""
  const upiUri = payee ? buildUpiUri({ payee, amount: Number(order?.totalAmount || 0), orderId: order?.id || "" }) : ""

  const handlePayOnlineUpi = () => {
    if (!payee) return
    setShowUpiModal(true)
    if (typeof window !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      try {
        const link = document.createElement("a")
        link.href = upiUri
        link.rel = "noopener noreferrer"
        link.click()
      } catch (err) {
        console.warn("Could not launch deep link:", err)
      }
    }
  }

  const handleCopyVpa = async () => {
    if (!payee) return
    try {
      await navigator.clipboard.writeText(vpa)
      setCopiedVpa(true)
      setTimeout(() => setCopiedVpa(false), 2000)
    } catch (e) {
      console.warn("Clipboard access denied:", e)
    }
  }

  const currentStatus: OrderStatus = order?.orderStatus ?? "RECEIVED"

  const kind = order?.orderType === "DELIVERY" || order?.orderType === "TAKEAWAY" ? order.orderType : "DINE_IN"
  const steps = STEPS[kind]
  const found = steps.findIndex((step) => step.key === currentStatus)
  // a finished order (or one marked served) has reached the last plate
  const at = found === -1 ? steps.length - 1 : found
  const finished = at === steps.length - 1

  const tokenId = order ? order.id.slice(-3).toUpperCase() : "…"
  const menuPath = guestMenuPath(restaurantSlug, tableId, order?.tableKey)
  // a cancelled order is never asked for money
  const isLive = currentStatus !== "CANCELLED"
  const isPayAtCounterPending =
    isLive && order?.paymentMethod === "PAY_AT_COUNTER" && order?.paymentStatus === "PENDING"
  const isCodPending =
    isLive && order?.paymentMethod === "COD" && order?.paymentStatus === "PENDING"
  const isUpiPending =
    isLive && order?.paymentMethod === "UPI_INSTANT" && order?.paymentStatus === "PENDING"

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    )
  }

  const handleFeedbackSubmit = async () => {
    const payload = {
      rating: selectedRating,
      tags: selectedTags,
      comment: feedbackComment.trim() || undefined,
      token: order?.trackingToken || trackingToken,
    }
    if (!order?.id) return
    setFeedbackSubmitted(true) // optimistic; rolled back below if the server refuses
    try {
      await api.orders.submitFeedback(order.id, payload)
      // kept on this device only once the restaurant has it, so a failed save never shows as recorded after a reload
      submitFeedback({ rating: selectedRating, tags: selectedTags })
    } catch (err) {
      setFeedbackSubmitted(false)
      toast.error(errMsg(err, "We couldn't save your feedback. Please try again."))
    }
  }

  const total = `₹${Number(order?.totalAmount || 0).toFixed(2)}`
  const canPayOnline = Boolean(order && order.paymentStatus === "PENDING" && order.orderStatus !== "CANCELLED" && order.onlinePayment?.available && (order.trackingToken || trackingToken))
  // one green button per screen: when card and UPI through Razorpay is offered, the plain UPI code is the second choice
  const upiButton = (label: string) =>
    payee && (
      <Button type="button" size="lg" variant={canPayOnline ? "secondary" : "default"} onClick={handlePayOnlineUpi} className="w-full">
        <QrCode className="h-5 w-5" />
        {label}
      </Button>
    )
  const where = tableId ? `Table ${tableId}` : order?.tableNumber ? `Table ${order.tableNumber}` : kind === "DELIVERY" ? "Delivery" : "Takeaway"

  return (
    <div className="min-h-dvh bg-surface pb-12 text-ink">
      <header className="sticky top-0 z-30 rounded-b-[28px] bg-surface-mid">
        <div className="mx-auto flex max-w-xl items-center gap-1 px-2 py-2.5">
          <button type="button" onClick={() => navigate(menuPath)} aria-label="Back to menu" className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-leaf hover:bg-surface-high">
            <ArrowLeft className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-[22px] font-semibold leading-7">{!order ? "Your order" : isLive ? steps[at].title : "Order cancelled"}</h1>
            {(order || tableId) && <p className="text-[15px] leading-5 text-ink-2">{where}</p>}
          </div>
          {order && (
            <p className="shrink-0 pr-3 text-right">
              <span className="block text-sm leading-4 text-ink-2">Token</span>
              <span className="font-heading text-[32px] font-bold leading-8 tabular-nums">{tokenId}</span>
            </p>
          )}
        </div>
      </header>

      {!order ? (
        loadFailed ? (
          <EmptyState role="alert" tone="stop" icon={SearchX} title="We couldn’t find this order" className="py-20" action={<Button type="button" size="lg" onClick={() => { setLoadFailed(false); setRetryKey((k) => k + 1) }}>Try again</Button>}>
            Check your connection, or open the link from your order confirmation again.
          </EmptyState>
        ) : (
          <div role="status" className="flex flex-col items-center gap-4 py-24 text-base text-ink-2">
            <Loader2 className="h-9 w-9 animate-spin text-leaf" />
            Loading your order…
          </div>
        )
      ) : (
        <div className="mx-auto w-full max-w-xl space-y-3 px-4 pt-4">
          {!isLive && (
            <Banner tone="stop" title="The restaurant cancelled this order">
              <p>This order will not be prepared{order.cancellationReason ? `. Reason: ${order.cancellationReason}` : "."}</p>
              {order.paymentStatus === "REFUND_PENDING" && <p className="mt-1">Your refund of {total} is on its way.</p>}
              {order.paymentStatus === "REFUNDED" && <p className="mt-1">₹{Number(order.refundAmount || order.totalAmount || 0).toFixed(2)} has been refunded.</p>}
            </Banner>
          )}

          {/* The row of plates: where this order is in the line */}
          {isLive && (
            <section aria-label="Order progress" className={CARD}>
              <ol className="flex">
                {steps.map((step, i) => {
                  const done = i < at || (finished && i === at)
                  const now = i === at && !finished
                  return (
                    <li key={step.key} aria-current={i === at ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-2">
                      {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-[22px] h-1 w-full", i <= at ? "bg-leaf" : "bg-surface-high")} />}
                      <span className={cn("relative z-10 grid h-12 w-12 place-items-center", now && "motion-safe:animate-[plate-turn_2.4s_ease-in-out_infinite]")}>
                        <ToneShape tone={done ? "good" : now ? "hand" : "quiet"} icon={done && i < at ? Check : step.icon} className={cn("h-12 w-12", !done && !now && "fill-surface-high text-ink-2")} />
                      </span>
                      <span className={cn("text-center text-[15px] leading-5", i === at ? "font-semibold" : "text-ink-2")}>{step.label}</span>
                    </li>
                  )
                })}
              </ol>
              <p role="status" className="mt-4 text-center text-base leading-6">{steps[at].line}</p>
            </section>
          )}

          {/* What is left to pay, and how */}
          {(isPayAtCounterPending || isCodPending || isUpiPending) && (
            <section aria-label="Payment" className={cn(CARD, "space-y-4")}>
              <div>
                <h2 className={HEAD}>{isUpiPending ? `Pay ${total} by UPI` : isCodPending ? `Pay ${total} on delivery` : `Pay ${total} at the counter`}</h2>
                <p className="mt-1 text-base leading-6 text-ink-2">
                  {isPayAtCounterPending
                    ? `Show token ${tokenId}. Cash, card or QR, any time before you leave.`
                    : isCodPending
                      ? "Keep cash ready, or scan the rider’s UPI code."
                      : payee
                        ? `You are paying ${payee.name}. Show the cashier when it is done: your order is marked paid once the restaurant sees the money.`
                        : order.payee === undefined
                          ? "Loading the payment details…"
                          : "UPI payment is not available right now. Please pay at the counter."}
                </p>
              </div>
              {upiButton(isUpiPending ? "Show UPI QR" : "Pay now by UPI")}
            </section>
          )}

          {/* Online payment into the restaurant's own Razorpay account: offered while the order is open and unpaid */}
          {order && order.paymentStatus === "PENDING" && order.orderStatus !== "CANCELLED" && order.onlinePayment?.available && (order.trackingToken || trackingToken) && (
            <PayOnlineCard
              orderId={order.id}
              token={(order.trackingToken || trackingToken) as string}
              total={Number(order.totalAmount || 0)}
              onPaid={() => useOrderTrackingStore.setState((s) => (s.order ? { order: { ...s.order, paymentStatus: "PAID", paymentMethod: "ONLINE", onlinePayment: { available: false } } } : s))}
            />
          )}

          {order.paymentStatus === "PAID" && (
            <Banner tone="good" title={`${total} paid. Thank you!`}>
              {order.paymentMethod === "PAY_AT_COUNTER" ? "Paid at the counter." : order.paymentMethod === "COD" ? "Paid on delivery." : order.paymentMethod === "ONLINE" ? "Paid online." : "Paid by UPI."}
            </Banner>
          )}

          {/* How was it? Shown once the food is served or the bill is paid */}
          {isLive && (currentStatus === "COMPLETED" || showFeedbackSheet || order.paymentStatus === "PAID") && (
            <section ref={feedbackRef} aria-label="Feedback" className={cn(CARD, "space-y-4")}>
              {!feedbackSubmitted ? (
                <>
                  <div>
                    <h2 className={HEAD}>How was it?</h2>
                    <p className="text-base text-ink-2">Only the restaurant sees this.</p>
                  </div>
                  <div className="flex justify-between gap-1 sm:justify-start sm:gap-3">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button key={star} type="button" aria-label={`${star} ${star === 1 ? "star" : "stars"}`} aria-pressed={selectedRating >= star} onClick={() => setSelectedRating(star)} className="grid h-14 w-14 place-items-center rounded-full hover:bg-surface-mid">
                        <Star className={cn("h-9 w-9", star <= selectedRating ? "fill-haldi text-haldi" : "text-edge")} />
                      </button>
                    ))}
                  </div>
                  {selectedRating > 0 && (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {FEEDBACK_TAGS.map((tag) => {
                          const on = selectedTags.includes(tag)
                          return (
                            <button type="button" key={tag} aria-pressed={on} onClick={() => toggleTag(tag)} className={cn("inline-flex min-h-11 items-center gap-1.5 px-4 text-[15px] font-semibold transition-[border-radius,background-color] duration-200", on ? "rounded-full bg-mist text-on-mist" : "rounded-xl ring-1 ring-inset ring-line")}>
                              {on && <Check className="h-4 w-4" />}
                              {tag}
                            </button>
                          )
                        })}
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between">
                          <label htmlFor="feedback-note" className="text-[15px] font-semibold">Anything to add? <span className="font-normal text-ink-2">(optional)</span></label>
                          <span className="text-sm tabular-nums text-ink-2">{feedbackComment.length} of 250</span>
                        </div>
                        <Textarea id="feedback-note" value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value.slice(0, 250))} maxLength={250} rows={2} />
                      </div>
                      <Button type="button" variant="secondary" size="lg" onClick={handleFeedbackSubmit} className="w-full">Send feedback</Button>
                    </>
                  )}
                </>
              ) : (
                <div role="status" className="flex items-center gap-3.5">
                  <ToneShape tone="good" className="h-11 w-11" />
                  <div>
                    <h2 className={HEAD}>Thank you</h2>
                    <p className="text-base text-ink-2">{selectedRating ? `You gave ${selectedRating} ${selectedRating === 1 ? "star" : "stars"}. ` : ""}The restaurant has your feedback.</p>
                  </div>
                </div>
              )}
            </section>
          )}

          {kind === "DELIVERY" && order.deliveryAddress && (
            <section className={CARD}>
              <h2 className={HEAD}>Going to</h2>
              <p className="mt-1 break-words text-base leading-6">{order.deliveryAddress}</p>
              {order.deliveryInstructions && <p className="break-words text-[15px] text-ink-2">{order.deliveryInstructions}</p>}
            </section>
          )}

          {/* The food and the bill */}
          <section aria-label="Your food" className={CARD}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className={HEAD}>Your food</h2>
              <KnownStatus of={PAYMENT_STATUS} status={!isLive && order.paymentStatus === "PENDING" ? "CANCELLED" : order.paymentStatus} />
            </div>
            <div className="space-y-2.5">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between gap-3 text-base leading-[22px]">
                  <div className="min-w-0 break-words">
                    {item.quantity} × {item.name}
                    {item.selectedModifiers.length > 0 && <p className="text-[15px] leading-5 text-ink-2">{item.selectedModifiers.map((m) => m.name).join(", ")}</p>}
                  </div>
                  <span className="shrink-0 tabular-nums">₹{rupees(fromPaise(linePaise(item.price, item.selectedModifiers.map((m) => m.price), item.quantity)))}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-base text-ink-2">
              {Number(order.subtotal || 0) > 0 && <div className="flex justify-between"><span>Food</span><span className="tabular-nums">₹{Number(order.subtotal).toFixed(2)}</span></div>}
              {/* GST is charged on food + service charge + delivery fee, so the charges come before it, as on the printed bill */}
              <ServiceChargeLine order={order} token={(order.trackingToken || trackingToken) as string | undefined} />
              {Number(order.deliveryFee || 0) > 0 && <div className="flex justify-between"><span>Delivery</span><span className="tabular-nums">₹{Number(order.deliveryFee).toFixed(2)}</span></div>}
              {Number(order.gstAmount || 0) > 0 && <div className="flex justify-between"><span>GST</span><span className="tabular-nums">₹{Number(order.gstAmount).toFixed(2)}</span></div>}
            </div>
            <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3 font-heading text-xl font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{total}</span>
            </div>
          </section>

          <Button type="button" variant="secondary" size="lg" onClick={() => navigate(menuPath)} className="w-full">
            <Plus className="h-5 w-5" />
            {tableId && isLive ? "Add more food" : "Order something else"}
          </Button>

          <Dialog open={showUpiModal} onOpenChange={setShowUpiModal}>
            <DialogContent className="max-h-[92dvh] space-y-4 overflow-y-auto sm:max-w-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <DialogTitle>Pay {total} by UPI</DialogTitle>
                  <p className="text-[15px] leading-5 text-ink-2">Scan with any UPI app, or open the one on this phone.</p>
                </div>
                <CloseButton onClick={() => setShowUpiModal(false)} />
              </div>

              <div className="mx-auto w-fit rounded-3xl p-4" style={{ background: "#fff" }}>
                <QrCodeImage value={upiUri} size={200} />
              </div>

              {payee && (
                <Banner tone="care" title={`Check that your app says “${payee.name}”`}>
                  Paying does not mark your order paid. The restaurant does that once the money arrives.
                </Banner>
              )}

              <div className="flex items-center justify-between gap-2 rounded-[14px] bg-surface-high py-1.5 pl-4 pr-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink-2">UPI ID</p>
                  <p className="break-all text-base font-semibold">{vpa}</p>
                </div>
                <Button type="button" variant="ghost" onClick={handleCopyVpa} className="shrink-0 px-4">
                  {copiedVpa ? <Check className="h-[18px] w-[18px]" /> : <Copy className="h-[18px] w-[18px]" />}
                  {copiedVpa ? "Copied" : "Copy"}
                </Button>
              </div>

              <Button
                type="button"
                size="lg"
                className="w-full"
                onClick={() => {
                  try {
                    const a = document.createElement("a")
                    a.href = upiUri
                    a.click()
                  } catch (e) {
                    console.warn("Could not launch app directly:", e)
                  }
                }}
              >
                Open my UPI app
                <ExternalLink className="h-5 w-5" />
              </Button>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  )
}

/**
 * The optional service charge on the guest's bill. It is never added by default (CCPA guidelines, 4 July 2022); while the bill is unpaid
 * the guest can remove it, or add it if they want to, and the server re-prices the bill.
 */
function ServiceChargeLine({ order, token }: { order: Order; token?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = Number(order.serviceChargeAmount || 0)
  const included = order.serviceChargeIncluded ?? amount > 0
  const offered = Number(order.serviceChargeOffered || order.serviceChargePercent || 0)
  // the live "paid" and "cancelled" events arrive before the server's own flag is read again, and it is not read again once the order is settled
  const open = order.paymentStatus === "PENDING" && order.orderStatus !== "CANCELLED"
  const canChange = Boolean(order.serviceChargeChangeable && open && token && (included || offered > 0))
  if (!included && !canChange) return null

  const change = async (include: boolean) => {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      const fresh = await api.orders.setServiceCharge(order.id, include, token)
      useOrderTrackingStore.setState((s) => (s.order ? {
        order: {
          ...s.order,
          serviceChargeAmount: fresh.serviceChargeAmount,
          gstAmount: fresh.gstAmount,
          totalAmount: fresh.totalAmount,
          serviceChargeIncluded: fresh.serviceChargeIncluded,
          serviceChargeOffered: fresh.serviceChargeOffered,
          serviceChargeChangeable: fresh.serviceChargeChangeable,
        },
      } : s))
    } catch (e) {
      setError(errMsg(e, "Could not change the service charge. Please ask the staff."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span>{included ? "Service charge (optional)" : `Service charge (${offered}%, optional)`}</span>
        <span className="flex items-center gap-2">
          {canChange && (
            <button
              type="button"
              disabled={busy}
              onClick={() => change(!included)}
              className="inline-flex min-h-11 min-w-16 items-center justify-center rounded-full px-3 text-[15px] font-semibold text-leaf hover:bg-surface-mid disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Updating" /> : included ? "Remove" : "Add"}
            </button>
          )}
          <span className="tabular-nums">{included ? `₹${amount.toFixed(2)}` : "Not added"}</span>
        </span>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-kokum">{error}</p>}
    </div>
  )
}

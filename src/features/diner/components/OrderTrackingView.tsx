import { useState, useEffect, useRef, useMemo } from "react"
import { useNavigate } from "react-router"
import {
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Plus,
  Hash,
  Zap,
  Store,
  Star,
  Sparkles,
  Heart,
  Check,
  Loader2,
  XCircle,
  Bike,
  MapPin,
  QrCode,
  Copy,
  ExternalLink,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { fromPaise, linePaise, rupees } from "@/lib/money"
import { useOrderTrackingStore } from "@/stores/useCartStore"
import { guestMenuPath } from "@/lib/tableLink"
import { api, errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { getSocket, joinOrderRoom } from "@/lib/socket"
import type { Order, OrderStatus } from "@/types/domain"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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

const FEEDBACK_TAGS = [
  "Fast Service",
  "Piping Hot",
  "Great Ambience",
  "Authentic Taste",
  "Polite Staff",
]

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
  const [selectedRating, setSelectedRating] = useState<number>(5)
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "Fast Service",
    "Piping Hot",
  ])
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

  const trackingSteps = useMemo(() => {
    if (order?.orderType === "DELIVERY") {
      return [
        {
          key: "RECEIVED" as OrderStatus,
          label: "Order Placed",
          icon: CheckCircle2,
          description: "Your order has been received by the kitchen",
        },
        {
          key: "PREPARING" as OrderStatus,
          label: "In Kitchen",
          icon: ChefHat,
          description: "Chef is actively preparing your dishes",
        },
        {
          key: "READY" as OrderStatus,
          label: "Packed & Ready",
          icon: CheckCircle2,
          description: "Order is packed and ready for dispatch",
        },
        {
          key: "DISPATCHED" as OrderStatus,
          label: "Out for Delivery",
          icon: Bike,
          description: "Rider is heading to your delivery address",
        },
      ]
    }
    if (order?.orderType === "TAKEAWAY") {
      return [
        {
          key: "RECEIVED" as OrderStatus,
          label: "Received",
          icon: CheckCircle2,
          description: "Your order has been received by the kitchen",
        },
        {
          key: "PREPARING" as OrderStatus,
          label: "In Kitchen",
          icon: ChefHat,
          description: "Chef is actively preparing your parcel",
        },
        {
          key: "READY" as OrderStatus,
          label: "Ready for Pickup!",
          icon: CheckCircle2,
          description: "Your parcel is ready at the counter",
        },
      ]
    }
    return [
      {
        key: "RECEIVED" as OrderStatus,
        label: "Received",
        icon: CheckCircle2,
        description: "Your order has been received by the kitchen",
      },
      {
        key: "PREPARING" as OrderStatus,
        label: "In Kitchen",
        icon: ChefHat,
        description: "Chef is actively preparing your dishes",
      },
      {
        key: "READY" as OrderStatus,
        label: "Ready!",
        icon: CheckCircle2,
        description: "Your order is plated and ready to serve",
      },
    ]
  }, [order?.orderType])

  const getStepState = (idx: number) => {
    if (currentStatus === "CANCELLED") return { isCompleted: false, isActive: false }
    if (currentStatus === "COMPLETED") {
      return { isCompleted: true, isActive: false }
    }
    if (order?.orderType === "DELIVERY") {
      if (currentStatus === "DISPATCHED") {
        if (idx <= 2) return { isCompleted: true, isActive: false }
        if (idx === 3) return { isCompleted: false, isActive: true }
        return { isCompleted: false, isActive: false }
      }
      if (currentStatus === "READY") {
        if (idx <= 1) return { isCompleted: true, isActive: false }
        if (idx === 2) return { isCompleted: false, isActive: true }
        return { isCompleted: false, isActive: false }
      }
      if (currentStatus === "PREPARING") {
        if (idx === 0) return { isCompleted: true, isActive: false }
        if (idx === 1) return { isCompleted: false, isActive: true }
        return { isCompleted: false, isActive: false }
      }
      if (idx === 0) return { isCompleted: false, isActive: true }
      return { isCompleted: false, isActive: false }
    } else {
      if (currentStatus === "READY") {
        return { isCompleted: true, isActive: false }
      }
      if (currentStatus === "PREPARING") {
        if (idx === 0) return { isCompleted: true, isActive: false }
        if (idx === 1) return { isCompleted: false, isActive: true }
        return { isCompleted: false, isActive: false }
      }
      if (idx === 0) return { isCompleted: false, isActive: true }
      return { isCompleted: false, isActive: false }
    }
  }

  const tokenId = order ? order.id.slice(-3).toUpperCase() : "…"
  const methodName = (m?: string) => (m === "PAY_AT_COUNTER" ? "Counter" : m === "COD" ? "Cash on Delivery" : m === "ONLINE" ? "Online" : "UPI")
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

  return (
    <div className="min-h-dvh bg-zinc-950 flex flex-col pb-12">
      {/* Top bar */}
      <div className="sticky top-0 z-30 flex items-center gap-1 bg-zinc-950/95 backdrop-blur-md border-b border-zinc-800 px-2 py-2">
        <button
          type="button"
          onClick={() => navigate(menuPath)}
          aria-label="Back to menu"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-base font-bold text-zinc-100 leading-tight">Live Order Tracker</h1>
          {(order || tableId) && <p className="text-xs text-zinc-400">{tableId ? `Table ${tableId}` : order?.orderType === "DELIVERY" ? "Delivery" : "Takeaway"}</p>}
        </div>
      </div>

      {!order ? (
        <div className="flex-1 px-4 py-16 max-w-md mx-auto w-full text-center" role={loadFailed ? "alert" : "status"}>
          {loadFailed ? (
            <>
              <XCircle className="mx-auto h-9 w-9 text-rose-400" />
              <p className="mt-3 text-sm font-semibold text-zinc-100">We couldn’t find this order</p>
              <p className="mt-1 text-xs text-zinc-400">Check your connection, or open the link from your order confirmation again.</p>
              <button
                type="button"
                onClick={() => { setLoadFailed(false); setRetryKey((k) => k + 1) }}
                className="mt-4 min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Try again
              </button>
            </>
          ) : (
            <>
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-emerald-400" />
              <p className="mt-3 text-xs text-zinc-400">Loading your order…</p>
            </>
          )}
        </div>
      ) : (
      <div className="flex-1 px-4 py-5 space-y-5 max-w-md mx-auto w-full">
        {/* Order Cancelled Banner */}
        {currentStatus === "CANCELLED" && (
          <div className="bg-rose-950/40 border border-rose-500/40 rounded-2xl p-5 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-bold uppercase">
              <XCircle className="h-3.5 w-3.5" />
              Order Cancelled
            </div>
            <p className="text-sm font-semibold text-rose-200">
              This order has been cancelled by the restaurant.
            </p>
            {order?.cancellationReason && (
              <p className="text-xs text-rose-300/80 bg-rose-900/30 rounded-lg p-2 border border-rose-800/40 font-mono">
                Reason: {order.cancellationReason}
              </p>
            )}
            {order?.paymentStatus === "REFUND_PENDING" && (
              <p className="text-xs text-amber-300 font-medium">
                A refund request of ₹{Number(order.totalAmount || 0).toFixed(2)} is pending settlement.
              </p>
            )}
            {order?.paymentStatus === "REFUNDED" && (
              <p className="text-xs text-emerald-300 font-medium">
                Refund of ₹{Number(order.refundAmount || order.totalAmount || 0).toFixed(2)} has been settled.
              </p>
            )}
          </div>
        )}

        {/* Token Card */}
        <div className="text-center py-5 bg-zinc-900 rounded-2xl border border-zinc-800 shadow-lg">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600/20 border border-emerald-600/30 mb-2">
            <Hash className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-emerald-400 font-bold text-xs uppercase tracking-wide">
              {order?.orderType === "TAKEAWAY"
                ? "Takeaway Token"
                : order?.orderType === "DELIVERY"
                ? "Delivery Token"
                : "Table Order Token"}
            </span>
          </div>
          <div className="text-5xl font-black text-zinc-100 tracking-tight">#{tokenId}</div>
          <p className="text-xs text-zinc-400 mt-1.5">
            {currentStatus === "CANCELLED"
              ? "This order will not be prepared"
              : currentStatus === "COMPLETED"
              ? "This order is complete"
              : order?.orderType === "TAKEAWAY"
              ? "Show this at counter for pickup"
              : order?.orderType === "DELIVERY"
              ? "Tracking reference for your delivery"
              : "Show this to your server"}
          </p>
        </div>

        {/* Delivery Destination card if delivery order */}
        {order?.orderType === "DELIVERY" && order?.deliveryAddress && (
          <div className="bg-purple-950/20 border border-purple-500/30 rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-purple-300">
              <MapPin className="h-3.5 w-3.5 text-purple-400" />
              Delivery Address
            </div>
            <p className="text-xs text-zinc-200 font-medium leading-relaxed">
              {order.deliveryAddress}
            </p>
            {order.deliveryInstructions && (
              <p className="text-[11px] text-purple-300/80 italic">
                Note: {order.deliveryInstructions}
              </p>
            )}
          </div>
        )}

        {/* Step Progress Tracker (a cancelled order has no progress to show) */}
        {isLive && <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-5 shadow-lg">
          <div className="mb-5">
            <h3 className="text-sm font-bold text-zinc-200">Live Order Progress</h3>
            <p className="text-xs text-zinc-500 mt-0.5">Real-time kitchen status</p>
          </div>

          {/* Stepper with explicit segment connectors - zero overflow */}
          <div className="space-y-0">
            {trackingSteps.map((step, idx) => {
              const { isCompleted, isActive } = getStepState(idx)
              const StepIcon = step.icon
              const isLast = idx === trackingSteps.length - 1

              // Connector segment state
              const nextStepState = !isLast ? getStepState(idx + 1) : null
              const isConnectorActive =
                isCompleted ||
                (isActive && idx === 0 && currentStatus !== "RECEIVED") ||
                Boolean(nextStepState?.isCompleted || nextStepState?.isActive)

              return (
                <div key={step.key} className="relative">
                  <div className="flex items-start gap-3.5">
                    {/* Circle Node */}
                    <div
                      className={cn(
                        "w-10 h-10 rounded-full flex items-center justify-center border-2 flex-shrink-0 transition-all duration-300 z-10",
                        isCompleted
                          ? "border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-950"
                          : isActive
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-400 animate-pulse shadow-lg shadow-emerald-500/30"
                          : "border-zinc-700 bg-zinc-800/80 text-zinc-500"
                      )}
                    >
                      <StepIcon className="h-4 w-4" />
                    </div>

                    {/* Step details */}
                    <div className="pt-1.5 flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p
                          className={cn(
                            "text-sm font-bold transition-colors",
                            isCompleted || isActive ? "text-zinc-100" : "text-zinc-500"
                          )}
                        >
                          {step.label}
                        </p>
                        {isCompleted && (
                          <span className="text-[11px] font-semibold text-emerald-400">
                            Completed ✓
                          </span>
                        )}
                        {isActive && (
                          <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                            In Progress
                          </span>
                        )}
                      </div>
                      <p
                        className={cn(
                          "text-xs mt-0.5 transition-colors",
                          isActive ? "text-emerald-400/90 font-medium" : "text-zinc-400"
                        )}
                      >
                        {step.description}
                      </p>
                    </div>
                  </div>

                  {/* Discrete vertical connector line strictly between this node and next */}
                  {!isLast && (
                    <div className="ml-5 my-1.5 pl-[1px]">
                      <div
                        className={cn(
                          "w-0.5 h-7 rounded-full transition-colors duration-500",
                          isConnectorActive ? "bg-emerald-500" : "bg-zinc-800"
                        )}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Served Celebration Banner */}
          {currentStatus === "COMPLETED" && (
            <div className="mt-5 p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-emerald-400 flex-shrink-0" />
              <div>
                <p className="text-xs font-bold text-emerald-300">Order Placed & Served!</p>
                <p className="text-[11px] text-zinc-300">
                  {tableId ? `All items have been served to Table ${tableId}. Enjoy your meal!` : "Your order is complete. Enjoy your meal!"}
                </p>
              </div>
            </div>
          )}
        </div>}

        {/* 1-Tap Experience Feedback Component (Triggered when order is Served / COMPLETED or Paid) */}
        {isLive && (currentStatus === "COMPLETED" || showFeedbackSheet || order?.paymentStatus === "PAID") && (
          <div
            ref={feedbackRef}
            className="bg-gradient-to-b from-zinc-900 to-zinc-900/90 rounded-2xl border border-amber-500/30 p-5 shadow-xl space-y-4 animate-in fade-in duration-300"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
                <h3 className="text-sm font-bold text-zinc-100">Rate Your Experience</h3>
              </div>
              <span className="text-[11px] font-medium text-amber-400/90 bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-400/20">
                1-Tap Feedback
              </span>
            </div>

            {!feedbackSubmitted ? (
              <>
                {/* 5-star rating selector */}
                <div className="flex items-center justify-center gap-2 py-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                      aria-pressed={selectedRating >= star}
                      onClick={() => setSelectedRating(star)}
                      className="p-2 rounded-lg transition-transform active:scale-90 hover:scale-110"
                    >
                      <Star
                        className={cn(
                          "h-7 w-7 transition-colors",
                          star <= selectedRating
                            ? "text-amber-400 fill-amber-400"
                            : "text-zinc-700"
                        )}
                      />
                    </button>
                  ))}
                </div>

                {/* Quick tag pills */}
                <div>
                  <p className="text-xs text-zinc-400 mb-2 font-medium">What stood out?</p>
                  <div className="flex flex-wrap gap-2">
                    {FEEDBACK_TAGS.map((tag) => {
                      const isSelected = selectedTags.includes(tag)
                      return (
                        <button
                          type="button"
                          key={tag}
                          aria-pressed={isSelected}
                          onClick={() => toggleTag(tag)}
                          className={cn(
                            "min-h-10 px-3.5 rounded-full text-xs font-semibold border transition-all duration-200",
                            isSelected
                              ? "bg-amber-400/20 border-amber-400 text-amber-300"
                              : "bg-zinc-800/80 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                          )}
                        >
                          {isSelected ? "✓ " : "+ "}
                          {tag}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Custom feedback comment input (strictly max 250 characters) */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="feedback-note" className="text-zinc-400 font-medium">
                      Add a quick note / compliment
                    </label>
                    <span className="text-[10px] text-zinc-500 font-mono">
                      {feedbackComment.length}/250
                    </span>
                  </div>
                  <textarea
                    id="feedback-note"
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value.slice(0, 250))}
                    maxLength={250}
                    placeholder="e.g. Piping hot misal, quick service! (max 250 chars)"
                    rows={2}
                    className="w-full text-xs bg-zinc-950/80 border border-zinc-800 focus:border-amber-400/60 rounded-xl p-2.5 text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-400/40 resize-none transition-all shadow-inner"
                  />
                </div>

                {/* Submit Feedback */}
                <button
                  onClick={handleFeedbackSubmit}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <Heart className="h-3.5 w-3.5 fill-current" />
                  Submit Feedback
                </button>
              </>
            ) : (
              <div className="text-center py-3 bg-zinc-950/60 rounded-xl border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-center gap-1 text-emerald-400">
                  <Check className="h-4 w-4" />
                  <span className="text-xs font-bold">Feedback Recorded</span>
                </div>
                <p className="text-xs text-zinc-300 font-medium">
                  Thank you for dining with us! ❤️
                </p>
                <div className="flex items-center justify-center gap-1 text-amber-400 text-xs">
                  {Array.from({ length: selectedRating }).map((_, i) => (
                    <Star key={i} className="h-3 w-3 fill-current" />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Payment Settled Verified Badge */}
        {order?.paymentStatus === "PAID" && (
          <div className="bg-emerald-950/30 border border-emerald-500/50 rounded-2xl p-4 flex items-center justify-between shadow-lg animate-in fade-in duration-300">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-emerald-300 block">
                  {order.paymentMethod === "PAY_AT_COUNTER"
                    ? "Paid at Counter • Thank You!"
                    : order.paymentMethod === "COD"
                    ? "Paid on Delivery • Thank You!"
                    : order.paymentMethod === "ONLINE"
                    ? "Paid online • Thank You!"
                    : "Paid via UPI • Thank You!"}
                </span>
                <span className="text-[11px] text-zinc-400">
                  {order.paymentMethod === "PAY_AT_COUNTER"
                    ? "Receipt closed by steward"
                    : "Payment confirmed by the restaurant"} · Total ₹{Number(order.totalAmount || 0).toFixed(2)}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-bold text-emerald-400 bg-emerald-400/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
              Confirmed ✓
            </span>
          </div>
        )}

        {/* Pay at Counter Outstanding Action Card */}
        {isPayAtCounterPending && (
          <div className="bg-amber-950/20 border border-amber-500/40 rounded-2xl p-4 space-y-3.5 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Store className="h-4 w-4 text-amber-400" />
                <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Pay at Billing Counter
                </span>
              </div>
              <span className="shrink-0 text-xs font-bold text-amber-400 bg-amber-400/10 px-2.5 py-0.5 rounded-full border border-amber-400/20">
                ₹{Number(order.totalAmount || 0).toFixed(2)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="text-zinc-400">Order Token:</span>
                <span className="font-mono font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded">
                  #{tokenId}
                </span>
              </div>
              {order.tableNumber && (
                <div className="flex items-center justify-between text-zinc-300">
                  <span className="text-zinc-400">Serving Table:</span>
                  <span className="font-semibold text-zinc-200">Table {order.tableNumber}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-zinc-300">
                <span className="text-zinc-400">Payment Mode:</span>
                <span className="text-amber-300 font-medium">Cash / Card / Counter POS</span>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Your order is sent to the kitchen. Please present your token to the cashier when settling your bill before leaving, or clear it right now from your table:
            </p>

            {payee && (
            <button
              onClick={handlePayOnlineUpi}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/20 border border-emerald-500/50 transition-all active:scale-[0.98]"
            >
              <QrCode className="h-4 w-4" />
              Pay Online via UPI QR (₹{Number(order.totalAmount || 0).toFixed(2)})
            </button>
            )}
          </div>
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

        {/* Cash on Delivery Outstanding Action Card */}
        {isCodPending && (
          <div className="bg-purple-950/20 border border-purple-500/40 rounded-2xl p-4 space-y-3.5 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bike className="h-4 w-4 text-purple-400" />
                <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                  Cash on Delivery (Pending)
                </span>
              </div>
              <span className="shrink-0 text-xs font-bold text-purple-400 bg-purple-400/10 px-2.5 py-0.5 rounded-full border border-purple-400/20">
                ₹{Number(order.totalAmount || 0).toFixed(2)}
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Your delivery order is being prepared. Please keep cash ready or scan the delivery partner's UPI QR upon arrival. You can also pay online now:
            </p>
            {payee && (
            <button
              onClick={handlePayOnlineUpi}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/20 border border-emerald-500/50 transition-all active:scale-[0.98]"
            >
              <QrCode className="h-4 w-4" />
              Pay Online via UPI QR (₹{Number(order.totalAmount || 0).toFixed(2)})
            </button>
            )}
          </div>
        )}

        {/* UPI Instant Outstanding Action Card */}
        {isUpiPending && (
          <div className="bg-emerald-950/20 border border-emerald-500/40 rounded-2xl p-4 space-y-3.5 shadow-lg">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                  UPI Payment Pending
                </span>
              </div>
              <span className="text-xs font-bold text-emerald-400 bg-emerald-400/10 px-2.5 py-0.5 rounded-full border border-emerald-400/20">
                ₹{Number(order.totalAmount || 0).toFixed(2)}
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {payee
                ? `Your order is sent to the kitchen. You can pay ${payee.name} by UPI below, then show the cashier. Your order is marked paid only when the restaurant confirms the money has arrived.`
                : order.payee === undefined
                ? "Your order is sent to the kitchen. Loading the payment details…"
                : "Your order is sent to the kitchen. UPI payment is not available right now: please pay at the counter."}
            </p>
            {payee && (
            <button
              onClick={handlePayOnlineUpi}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/20 border border-emerald-500/50 transition-all active:scale-[0.98]"
            >
              <QrCode className="h-4 w-4" />
              Show UPI QR / Open App (₹{Number(order.totalAmount || 0).toFixed(2)})
            </button>
            )}
          </div>
        )}

        {/* Order Summary & Items List */}
        {order && (
          <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                Order Summary
              </h3>
              <div className="flex items-center gap-1.5">
                {order.paymentStatus === "PAID" ? (
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Paid via {order.paymentMethod === "COD" ? "COD" : methodName(order.paymentMethod)}
                  </span>
                ) : !isLive ? (
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    {order.paymentStatus === "REFUNDED" ? "Refunded" : order.paymentStatus === "REFUND_PENDING" ? "Refund Pending" : "Cancelled"}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {order.paymentMethod === "PAY_AT_COUNTER"
                      ? "Pay at Counter Pending"
                      : order.paymentMethod === "COD"
                      ? "Cash on Delivery Pending"
                      : order.paymentMethod === "ONLINE"
                      ? "Online Payment Pending"
                      : "UPI Payment Pending"}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between gap-3 text-sm">
                  <div className="min-w-0 break-words">
                    <span className="text-zinc-200 font-medium">
                      {item.quantity}× {item.name}
                    </span>
                    {item.selectedModifiers.length > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        {item.selectedModifiers.map((m) => m.name).join(", ")}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-zinc-300 font-semibold tabular-nums">
                    ₹{rupees(fromPaise(linePaise(item.price, item.selectedModifiers.map((m) => m.price), item.quantity)))}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-zinc-800 pt-2.5 space-y-1 text-xs text-zinc-400">
              {Number(order.subtotal || 0) > 0 && <div className="flex justify-between"><span>Subtotal</span><span>₹{Number(order.subtotal).toFixed(2)}</span></div>}
              {/* GST is charged on food + service charge + delivery fee, so the charges come before it, as on the printed bill */}
              <ServiceChargeLine order={order} token={(order.trackingToken || trackingToken) as string | undefined} />
              {Number(order.deliveryFee || 0) > 0 && <div className="flex justify-between"><span>Delivery fee</span><span>₹{Number(order.deliveryFee).toFixed(2)}</span></div>}
              {Number(order.gstAmount || 0) > 0 && <div className="flex justify-between"><span>Taxes &amp; GST</span><span>₹{Number(order.gstAmount).toFixed(2)}</span></div>}
            </div>

            <div className="border-t border-zinc-800 pt-2.5 flex justify-between items-center">
              <span className="text-xs text-zinc-400">Total Amount</span>
              <span className="text-base font-bold text-emerald-400">
                ₹{Number(order.totalAmount || 0).toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* Add More Items CTA (Requirement 3: High-contrast Dark Styled Button) */}
        <button
          onClick={() => navigate(menuPath)}
          className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-850 active:scale-[0.99] border border-zinc-700/80 hover:border-emerald-500/50 text-zinc-100 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all duration-200"
        >
          <Plus className="h-4 w-4 text-emerald-400" />
          {tableId ? `Add More Items to Table ${tableId}` : "Order Something Else"}
        </button>

        {/* Dynamic Scannable UPI Payment Modal */}
        <Dialog open={showUpiModal} onOpenChange={setShowUpiModal}>
          <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-sm p-4 sm:p-5 space-y-4 text-center max-h-[90dvh] overflow-y-auto">
            <DialogHeader className="mb-1 text-left flex flex-row items-center justify-between">
              <div>
                <DialogTitle className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-emerald-400" />
                  Scan to Pay via UPI
                </DialogTitle>
                <p className="text-xs text-zinc-400 mt-0.5">Pay {payee?.name}. The restaurant confirms receipt.</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowUpiModal(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </DialogHeader>

            {/* Amount Badge */}
            <div className="py-2.5 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
              <span className="text-xs text-zinc-400">Total Payable:</span>
              <span className="text-lg font-black text-emerald-400">
                ₹{Number(order?.totalAmount || 0).toFixed(2)}
              </span>
            </div>

            {payee && (
              <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-left">
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">You are paying</p>
                <p className="text-sm font-bold text-zinc-100">{payee.name}</p>
                <p className="mt-1 text-[11px] leading-snug text-zinc-400">Before you confirm, check that your UPI app shows this name. Paying does not mark your order paid: the restaurant does that once the money arrives.</p>
              </div>
            )}

            {/* Dynamic Scannable QR Code */}
            <div className="flex justify-center p-3 bg-white rounded-2xl shadow-inner mx-auto w-fit">
              <QrCodeImage value={upiUri} size={180} />
            </div>

            <p className="text-[11px] text-zinc-400 leading-snug">
              Scan using any UPI app (Google Pay, PhonePe, Paytm, CRED or BHIM)
            </p>

            {/* Copyable UPI VPA ID */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
              <div className="min-w-0 flex-1 text-left">
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">UPI ID / VPA</p>
                <p className="font-mono font-bold text-zinc-200 break-all">{vpa}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyVpa}
                className="flex shrink-0 min-h-10 items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 font-medium transition-colors"
              >
                {copiedVpa ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {/* Mobile Launch App Button */}
            <button
              onClick={() => {
                try {
                  const a = document.createElement("a")
                  a.href = upiUri
                  a.click()
                } catch (e) {
                  console.warn("Could not launch app directly:", e)
                }
              }}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/20 transition-all active:scale-[0.98]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in UPI App (GPay / PhonePe)
            </button>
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
              className="inline-flex min-h-11 min-w-16 justify-center items-center rounded-lg border border-zinc-700 px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-emerald-500/60 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-label="Updating" /> : included ? "Remove" : "Add"}
            </button>
          )}
          <span className="tabular-nums">{included ? `₹${amount.toFixed(2)}` : "Not added"}</span>
        </span>
      </div>
      {error && <p role="alert" className="text-[11px] text-rose-300">{error}</p>}
    </div>
  )
}

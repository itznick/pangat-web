import { ArrowRight } from "lucide-react"
import { useCartStore } from "@/stores/useCartStore"

interface FloatingCartPillProps {
  onViewOrder: () => void
  /** Outlet GST so the pill total matches the checkout total */
  gstPercentage?: number
  serviceChargePercentage?: number
}

export function FloatingCartPill({ onViewOrder, gstPercentage = 5, serviceChargePercentage = 0 }: FloatingCartPillProps) {
  const itemCount = useCartStore((s) => s.itemCount())
  const total = useCartStore((s) => s.total(gstPercentage, serviceChargePercentage))

  if (itemCount === 0) return null

  const items = `${itemCount} ${itemCount === 1 ? "item" : "items"}`
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-lg px-4">
      <button
        type="button"
        onClick={onViewOrder}
        aria-label={`Review order, ${items}`}
        className="pointer-events-auto flex min-h-16 w-full touch-manipulation items-center justify-between gap-3 rounded-full bg-leaf py-2 pl-6 pr-2 text-left text-on-leaf shadow-lg animate-in slide-in-from-bottom-4"
      >
        <span className="min-w-0">
          <span className="block font-heading text-xl font-semibold leading-6 tabular-nums">₹{Number(total || 0).toFixed(2)}</span>
          <span className="block text-sm leading-[18px]">{items}. Tap to check your order</span>
        </span>
        <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-on-leaf text-leaf"><ArrowRight className="h-5 w-5" /></span>
      </button>
    </div>
  )
}

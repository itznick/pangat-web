import { useState } from "react"
import { Loader2 } from "lucide-react"
import { useAdminStore } from "@/stores/useAdminStore"
import { errMsg } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"
import type { Order } from "@/types/domain"

/** Roles the server lets change the service charge at billing (the kitchen never touches money). */
const BILLING_ROLES = ["SUPER_OWNER", "STORE_MANAGER", "STEWARD", "CASHIER"]

/**
 * The optional service charge on an unpaid bill. It is never added by default (CCPA guidelines, 4 July 2022): staff add it only
 * when the guest asks, and remove it whenever the guest asks, until the bill is paid. The server re-prices GST and the total.
 */
export function ServiceChargeToggle({ order, outletRate, role, className }: { order: Order; outletRate?: number; role?: string; className?: string }) {
  const setServiceCharge = useAdminStore((s) => s.setServiceCharge)
  const [busy, setBusy] = useState(false)
  const amount = Number(order.serviceChargeAmount || 0)
  const included = order.serviceChargeIncluded ?? amount > 0
  const orderRate = Number(order.serviceChargeOffered || order.serviceChargePercent || 0)
  const offered = orderRate > 0 ? orderRate : Number(outletRate || 0)
  // The server's rule: unpaid, not cancelled and no bill number yet
  const unpaid = order.serviceChargeChangeable
    ?? (order.paymentStatus === "PENDING" && order.orderStatus !== "CANCELLED" && !(order as { billNumber?: string | null }).billNumber)
  if (!unpaid || !role || !BILLING_ROLES.includes(role) || (!included && offered <= 0)) return null

  const toggle = async () => {
    setBusy(true)
    try {
      await setServiceCharge(order.id, !included)
      toast.success(included ? "Service charge removed from the bill" : "Service charge added to the bill")
    } catch (e) {
      toast.error(errMsg(e, "Could not change the service charge"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      title={included ? "Remove the optional service charge (the guest asked)" : "Add the optional service charge (only if the guest asked)"}
      className={cn(
        "inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-700 transition-colors hover:border-emerald-500 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300",
        className,
      )}
    >
      {busy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
      <span>{included ? `Remove service ₹${amount.toFixed(2)}` : `Add ${offered}% service`}</span>
    </button>
  )
}

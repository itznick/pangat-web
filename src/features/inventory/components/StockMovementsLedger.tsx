import { useState } from "react"
import { useQuery } from "@/hooks/useQuery"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { selectClass } from "@/components/ui/field"
import { Banner, KnownStatus } from "@/components/ui/status"
import { EmptyState } from "@/components/ui/empty"
import { api, errMsg } from "@/lib/api"
import { amount } from "@/lib/units"
import { cn } from "@/lib/utils"
import { Archive, History, Loader2, PackagePlus, Pencil, Search, Trash2, Undo2, Utensils } from "lucide-react"
import type { StockMovement, StockMovementType } from "@/types/domain"

const MOVE = {
  OPENING_STOCK: { tone: "quiet", label: "First count", icon: Archive },
  RECEIVED: { tone: "good", label: "Delivery", icon: PackagePlus },
  ORDER_CONSUMPTION: { tone: "quiet", label: "Used in an order", icon: Utensils },
  ORDER_CANCELLATION_REVERSAL: { tone: "hand", label: "Back from a cancelled order", icon: Undo2 },
  MANUAL_ADJUSTMENT: { tone: "hand", label: "Corrected", icon: Pencil },
  WASTAGE: { tone: "care", label: "Taken off", icon: Trash2 },
} as const

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })

interface Props {
  restaurantId: string
}

const NO_MOVEMENTS: StockMovement[] = []

export function StockMovementsLedger({ restaurantId }: Props) {
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<string>("ALL")

  const ledger = useQuery(
    async () => {
      const res = await api.inventory.listMovements(restaurantId, { type: typeFilter === "ALL" ? undefined : (typeFilter as StockMovementType), limit: 50 })
      return res.items || []
    },
    `${restaurantId}|${typeFilter}`,
  )
  const movements: StockMovement[] = ledger.data ?? ledger.lastData ?? NO_MOVEMENTS
  const loading = ledger.loading
  const fetchMovements = ledger.reload

  const filteredMovements = movements.filter((m) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      m.ingredient?.name.toLowerCase().includes(q) ||
      m.reason.toLowerCase().includes(q) ||
      (m.referenceOrderId && m.referenceOrderId.toLowerCase().includes(q))
    )
  })

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
          <Input type="search" aria-label="Search the history" placeholder="Search ingredient or reason" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-12" />
        </div>
        <select aria-label="What happened" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={cn(selectClass, "sm:w-auto")}>
          <option value="ALL">Everything</option>
          {Object.entries(MOVE).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
        </select>
      </div>

      {ledger.error ? (
        <Banner tone="stop" title="The history could not be loaded" actions={<Button variant="secondary" onClick={fetchMovements}>Try again</Button>}>{errMsg(ledger.error, "Check your internet, then try again.")}</Banner>
      ) : (
        <section className="overflow-hidden rounded-3xl bg-surface-low">
          {loading ? (
            <p role="status" className="flex items-center justify-center gap-2 py-16 text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading the history…</p>
          ) : filteredMovements.length === 0 ? (
            <EmptyState icon={History} title="No stock movements here">{search || typeFilter !== "ALL" ? "Try another word, or look at everything." : "Every delivery, order and correction is written down here."}</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {filteredMovements.map((mov) => {
                const qty = Number(mov.quantity)
                const unit = mov.ingredient?.unit
                return (
                  <li key={mov.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-base font-semibold leading-6">{mov.ingredient?.name || "Ingredient"}</p>
                      <p className="text-base leading-6"><b className="font-semibold">{qty > 0 ? "+" : "−"}{amount(Math.abs(qty), unit)}</b><span className="text-ink-2">, {amount(mov.balanceAfter, unit)} after</span></p>
                      {mov.reason && <p className="break-words text-sm leading-5 text-ink-2">{mov.reason}</p>}
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end">
                      <KnownStatus of={MOVE} status={mov.type} />
                      <time dateTime={mov.createdAt} className="text-sm text-ink-2">{when(mov.createdAt)}</time>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </>
  )
}

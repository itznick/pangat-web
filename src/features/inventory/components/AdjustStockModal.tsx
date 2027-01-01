import { useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { FilterChips, ViewTabs } from "@/components/ui/chips"
import { api, errMsg } from "@/lib/api"
import { amount, unitName } from "@/lib/units"
import { Loader2 } from "lucide-react"
import type { Ingredient } from "@/types/domain"

/** Each side has its own reasons: nobody adds stock because it was spilt. They are kept in the history as written here. */
const REASONS = {
  ADD: ["Counted again", "Bought nearby", "Other"],
  DEDUCT: ["Counted again", "Spoilt", "Spilt", "Sent back", "Other"],
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  ingredient: Ingredient | null
  onStockAdjusted: (updated: Ingredient) => void
}

export function AdjustStockModal({
  open,
  onOpenChange,
  restaurantId,
  ingredient,
  onStockAdjusted,
}: Props) {
  const [mode, setMode] = useState<"ADD" | "DEDUCT">("ADD")
  const [qty, setQty] = useState("")
  const [selectedReason, setSelectedReason] = useState(REASONS.ADD[0])
  const [customNote, setCustomNote] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Nothing typed for one ingredient may be applied to the next one
  useOnChange(ingredient?.id ?? "", () => {
    setMode("ADD")
    setQty("")
    setSelectedReason(REASONS.ADD[0])
    setCustomNote("")
    setError(null)
  })

  if (!ingredient) return null

  const currentStock = Number(ingredient.currentStock)
  const deltaValue = parseFloat(qty) || 0
  const finalDelta = mode === "ADD" ? deltaValue : -deltaValue
  const projectedBalance = Math.round((currentStock + finalDelta) * 1000) / 1000

  const tooMuch = projectedBalance < 0
  const pickMode = (m: "ADD" | "DEDUCT") => { setMode(m); setSelectedReason(REASONS[m][0]) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (deltaValue <= 0) {
      setError("Type how much")
      return
    }

    if (projectedBalance < 0) {
      setError(`You only have ${amount(currentStock, ingredient.unit)}`)
      return
    }

    setLoading(true)
    setError(null)

    const fullReason = customNote.trim()
      ? `${selectedReason} - ${customNote.trim()}`
      : selectedReason

    try {
      const res = await api.inventory.adjustStock(ingredient.id, restaurantId, {
        quantityDelta: finalDelta,
        reason: fullReason,
        type: mode === "DEDUCT" ? "WASTAGE" : "MANUAL_ADJUSTMENT",
      })

      onStockAdjusted(res.ingredient)
      onOpenChange(false)
      setQty("")
      setCustomNote("")
    } catch (err) {
      setError(errMsg(err, "Could not save the new count"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct {ingredient.name}</DialogTitle>
          <DialogDescription>You have {amount(currentStock, ingredient.unit)} now.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Banner tone="stop">{error}</Banner>}
          <ViewTabs label="Add or take off" value={mode} onChange={pickMode} tabs={[{ value: "ADD", label: "Add" }, { value: "DEDUCT", label: "Take off" }]} />
          <Field
            label={`How much, in ${unitName(ingredient.unit, 2)}`}
            htmlFor="adj-amount"
            error={tooMuch ? `You only have ${amount(currentStock, ingredient.unit)}` : undefined}
            hint={deltaValue > 0 ? `${amount(projectedBalance, ingredient.unit)} after this` : undefined}
          >
            <Input id="adj-amount" type="number" step="any" min="0.001" inputMode="decimal" aria-invalid={tooMuch} value={qty} onChange={(e) => setQty(e.target.value)} required />
          </Field>
          <div>
            <p className="mb-1.5 text-[15px] font-semibold leading-5">Why</p>
            <FilterChips label="Why" value={selectedReason} onChange={setSelectedReason} chips={REASONS[mode].map((r) => ({ value: r, label: r }))} className="flex-wrap" />
          </div>
          <Field label="Note" optional htmlFor="adj-notes"><Input id="adj-notes" placeholder="Shelf 3, burnt gravy…" value={customNote} onChange={(e) => setCustomNote(e.target.value)} /></Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>Not now</Button>
            <Button type="submit" disabled={loading || deltaValue <= 0 || tooMuch}>{loading && <Loader2 className="h-5 w-5 animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

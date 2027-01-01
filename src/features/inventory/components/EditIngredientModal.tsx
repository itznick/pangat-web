import { useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { unitName } from "@/lib/units"
import { Archive, Loader2 } from "lucide-react"
import type { Ingredient } from "@/types/domain"

interface Props {
  ingredient: Ingredient | null
  restaurantId: string
  onOpenChange: (open: boolean) => void
  onIngredientUpdated: (ingredient: Ingredient) => void
}

/**
 * Rename an ingredient, change its alert threshold or cost, or archive it (T-064). Stock itself changes only through
 * Adjust or Receive, so every change in quantity keeps its own entry in the stock ledger.
 */
export function EditIngredientModal({ ingredient, restaurantId, onOpenChange, onIngredientUpdated }: Props) {
  const [name, setName] = useState("")
  const [minimumStock, setMinimumStock] = useState("0")
  const [costPerUnit, setCostPerUnit] = useState("0")
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useOnChange(ingredient?.id ?? "", () => {
    if (!ingredient) return
    setName(ingredient.name)
    setMinimumStock(String(ingredient.minimumStock ?? 0))
    setCostPerUnit(String(ingredient.costPerUnit ?? 0))
    setConfirmArchive(false)
    setError(null)
  }, { runOnMount: true })

  if (!ingredient) return null
  const archived = ingredient.isActive === false

  const save = async (patch: Parameters<typeof api.inventory.updateIngredient>[2]) => {
    setLoading(true)
    setError(null)
    try {
      const updated = await api.inventory.updateIngredient(ingredient.id, restaurantId, patch)
      onIngredientUpdated(updated)
      onOpenChange(false)
    } catch (err) {
      setError(errMsg(err, "Could not save the ingredient"))
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const min = Number(minimumStock)
    const cost = Number(costPerUnit)
    if (!name.trim()) return setError("Enter the ingredient name")
    if (!Number.isFinite(min) || min < 0) return setError("The warning amount cannot be below zero")
    if (!Number.isFinite(cost) || cost < 0) return setError("The cost cannot be below zero")
    void save({ name: name.trim(), minimumStock: min, costPerUnit: cost })
  }

  return (
    <Dialog open={!!ingredient} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {ingredient.name}</DialogTitle>
          <DialogDescription>To change how much you have, use Correct or Receive delivery.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Banner tone="stop">{error}</Banner>}
          <Field label="Name" htmlFor="edit-ing-name"><Input id="edit-ing-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></Field>
          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:gap-4">
            <Field label={`Warn me at (${unitName(ingredient.unit, 2)})`} htmlFor="edit-ing-min"><Input id="edit-ing-min" type="number" step="any" min="0" inputMode="decimal" value={minimumStock} onChange={(e) => setMinimumStock(e.target.value)} /></Field>
            <Field label={`Cost for 1 ${unitName(ingredient.unit)} (₹)`} htmlFor="edit-ing-cost"><Input id="edit-ing-cost" type="number" step="any" min="0" inputMode="decimal" value={costPerUnit} onChange={(e) => setCostPerUnit(e.target.value)} /></Field>
          </div>
          {archived ? (
            <Banner tone="quiet" icon={Archive} title="This ingredient is put away" actions={<Button type="button" variant="secondary" disabled={loading} onClick={() => save({ isActive: true })}>Bring it back</Button>} />
          ) : confirmArchive ? (
            <Banner tone="care" title={`Put ${ingredient.name} away?`} actions={<><Button type="button" variant="ghost" disabled={loading} onClick={() => setConfirmArchive(false)}>Keep it</Button><Button type="button" variant="destructive" disabled={loading} onClick={() => save({ isActive: false })}>Put away</Button></>}>
              It leaves this list and can no longer be added to recipes. You can bring it back later.
            </Banner>
          ) : (
            <Button type="button" variant="ghost" onClick={() => setConfirmArchive(true)} className="-ml-4 text-kokum"><Archive className="h-5 w-5" /> Put this ingredient away</Button>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>Not now</Button>
            <Button type="submit" disabled={loading}>{loading && <Loader2 className="h-5 w-5 animate-spin" />} Save changes</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

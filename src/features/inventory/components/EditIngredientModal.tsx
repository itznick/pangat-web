import { useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, errMsg } from "@/lib/api"
import { Loader2, Pencil, AlertCircle } from "lucide-react"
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
    if (!Number.isFinite(min) || min < 0) return setError("The alert threshold cannot be negative")
    if (!Number.isFinite(cost) || cost < 0) return setError("The cost cannot be negative")
    void save({ name: name.trim(), minimumStock: min, costPerUnit: cost })
  }

  return (
    <Dialog open={!!ingredient} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-[440px] w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-zinc-900 dark:text-zinc-50">
            <Pencil className="w-5 h-5 text-emerald-600" />
            Edit {ingredient.name}
          </DialogTitle>
          <DialogDescription>
            Change the name, the low-stock alert or the cost. To change the quantity, use Adjust or Receive stock.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {error && (
            <div role="alert" className="flex items-center gap-2 p-3 text-sm text-rose-700 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="edit-ing-name">Ingredient name</Label>
            <Input id="edit-ing-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-ing-min">Alert threshold ({ingredient.unit})</Label>
              <Input id="edit-ing-min" type="number" step="any" min="0" value={minimumStock} onChange={(e) => setMinimumStock(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-ing-cost">Cost per {ingredient.unit} (₹)</Label>
              <Input id="edit-ing-cost" type="number" step="any" min="0" value={costPerUnit} onChange={(e) => setCostPerUnit(e.target.value)} />
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-sm">
            {archived ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-zinc-600 dark:text-zinc-400">This ingredient is archived.</span>
                <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => save({ isActive: true })}>Restore</Button>
              </div>
            ) : confirmArchive ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-zinc-700 dark:text-zinc-300">Archive it? It leaves the list and can no longer be added to recipes.</span>
                <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => setConfirmArchive(false)}>Keep it</Button>
                <Button type="button" size="sm" disabled={loading} onClick={() => save({ isActive: false })} className="bg-rose-600 hover:bg-rose-700 text-white">Archive</Button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmArchive(true)} className="text-rose-600 hover:underline underline-offset-4">
                Archive this ingredient
              </button>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancel</Button>
            <Button type="submit" disabled={loading} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

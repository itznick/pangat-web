import { inr } from "@/lib/money"
import { useState, useEffect } from "react"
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
import { Badge } from "@/components/ui/badge"
import { api, ApiError, errMsg } from "@/lib/api"
import { Loader2, ChefHat, Plus, Trash2, AlertCircle, History } from "lucide-react"
import type { Ingredient, MenuItem, Recipe, UnitOfMeasure } from "@/types/domain"
import { compatibleUnits } from "@/lib/units"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  menuItem: MenuItem | null
  ingredients: Ingredient[]
  onRecipeSaved: (recipe: Recipe) => void
  /** Called after the dish's recipe was removed (it stops deducting stock) */
  onRecipeRemoved?: (menuItemId: string) => void
}

interface IngredientRow {
  ingredientId: string
  quantity: string
  unit: UnitOfMeasure
}

/** A small first portion in the ingredient's own unit: 100 of a KG or PIECE ingredient would be 100 kilos or pieces per plate */
const PORTION: Partial<Record<UnitOfMeasure, string>> = { GRAM: "100", ML: "100", KG: "0.1", LITRE: "0.1" }
const portionOf = (unit?: UnitOfMeasure) => (unit && PORTION[unit]) || "1"
const newRow = (ing?: Ingredient): IngredientRow => ({ ingredientId: ing?.id || "", quantity: portionOf(ing?.unit), unit: ing?.unit || "GRAM" })

export function RecipeModal({
  open,
  onOpenChange,
  restaurantId,
  menuItem,
  ingredients,
  onRecipeSaved,
  onRecipeRemoved,
}: Props) {
  const [currentRecipe, setCurrentRecipe] = useState<Recipe | null>(null)
  const [notes, setNotes] = useState("")
  const [rows, setRows] = useState<IngredientRow[]>([])
  const [fetching, setFetching] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const handleRemoveRecipe = async () => {
    if (!menuItem || !currentRecipe) return
    setLoading(true)
    setError(null)
    try {
      await api.inventory.removeRecipe(menuItem.id, restaurantId)
      onRecipeRemoved?.(menuItem.id)
      setConfirmRemove(false)
      onOpenChange(false)
    } catch (err) {
      setError(errMsg(err, "Could not remove the recipe"))
    } finally {
      setLoading(false)
    }
  }

  // closing (or no item) clears the form
  useOnChange(`${open}|${menuItem?.id}`, () => {
    if (!open || !menuItem) {
      setCurrentRecipe(null)
      setRows([])
      setNotes("")
      setError(null)
    }
  })

  useEffect(() => {
    if (!open || !menuItem) return

    let alive = true
    const loadRecipe = async () => {
      setFetching(true)
      setLoadError(null)
      try {
        const recipe = await api.inventory.getRecipeForMenuItem(menuItem.id, restaurantId)
        if (!alive) return
        setCurrentRecipe(recipe)
        setNotes(recipe.notes || "")
        if (recipe.ingredients && recipe.ingredients.length > 0) {
          setRows(
            recipe.ingredients.map((ri) => ({
              ingredientId: ri.ingredientId,
              quantity: String(ri.quantity),
              unit: ri.unit,
            }))
          )
        } else {
          setRows([newRow(ingredients[0])])
        }
      } catch (err) {
        if (!alive) return
        // Only a 404 means "no recipe yet". Anything else must not look like it: saving would replace a recipe nobody saw
        if (!(err instanceof ApiError && err.status === 404)) {
          setLoadError(errMsg(err, "Could not load the recipe"))
          return
        }
        setCurrentRecipe(null)
        setNotes("")
        setRows([newRow(ingredients[0])])
      } finally {
        if (alive) setFetching(false)
      }
    }

    loadRecipe()
    return () => { alive = false }
    // not on `ingredients`: the page makes a new list on every render, and reloading would wipe what is being typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, menuItem, restaurantId, attempt])

  if (!menuItem) return null

  const handleAddRow = () => {
    setRows([...rows, newRow(ingredients[0])])
  }

  const handleRemoveRow = (index: number) => {
    if (rows.length === 1) return
    setRows(rows.filter((_, idx) => idx !== index))
  }

  const handleRowChange = (index: number, field: keyof IngredientRow, value: string) => {
    const updated = [...rows]
    updated[index] = { ...updated[index], [field]: value } as IngredientRow
    // If ingredient changed, sync unit with that ingredient's default unit
    if (field === "ingredientId") {
      const ing = ingredients.find((i) => i.id === value)
      if (ing) {
        if (rows[index].quantity === portionOf(rows[index].unit)) updated[index].quantity = portionOf(ing.unit)
        updated[index].unit = ing.unit
      }
    }
    setRows(updated)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    for (const r of rows) {
      if (!r.ingredientId) {
        setError("Every ingredient row must have a selected ingredient")
        return
      }
      if (!parseFloat(r.quantity) || parseFloat(r.quantity) <= 0) {
        setError("Ingredient quantities must be greater than zero")
        return
      }
    }

    setLoading(true)
    setError(null)

    try {
      const saved = await api.inventory.upsertRecipe(restaurantId, {
        menuItemId: menuItem.id,
        notes: notes.trim() || undefined,
        ingredients: rows.map((r) => ({
          ingredientId: r.ingredientId,
          quantity: parseFloat(r.quantity),
          unit: r.unit,
        })),
      })

      onRecipeSaved(saved)
      onOpenChange(false)
    } catch (err) {
      setError(errMsg(err, "Failed to save recipe"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-[620px] w-full max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between pr-4">
            <DialogTitle className="flex items-center gap-2 text-zinc-900 dark:text-zinc-50">
              <ChefHat className="w-5 h-5 text-amber-600" />
              Configure Dish Recipe
            </DialogTitle>
            {currentRecipe && (
              <Badge variant="outline" className="flex items-center gap-1 font-mono text-xs bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200">
                <History className="w-3 h-3" />
                Active Version: v{currentRecipe.version}
              </Badge>
            )}
          </div>
          <DialogDescription>
            Specify raw ingredient portions for <strong>{menuItem.name}</strong>. Pangat will automatically deduct these amounts when an order is received.
          </DialogDescription>
        </DialogHeader>

        {fetching ? (
          <div className="py-12 flex flex-col items-center justify-center text-zinc-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Loading dish recipe data...</p>
          </div>
        ) : loadError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg">
            <span>{loadError}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            {error && (
              <div className="flex items-center gap-2 p-3 text-sm text-rose-700 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="p-3 bg-zinc-100/70 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Dish Name</p>
                <p className="font-bold text-zinc-900 dark:text-zinc-100">{menuItem.name}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Selling Price</p>
                <p className="font-bold text-zinc-900 dark:text-zinc-100">{inr(menuItem.price)}</p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs uppercase font-bold tracking-wider text-zinc-500">
                  Required Ingredients ({rows.length})
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddRow}
                  className="h-7 text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Ingredient
                </Button>
              </div>

              <div className="space-y-2">
                {rows.map((row, idx) => {
                  return (
                  <div
                    key={idx}
                    className="p-3 bg-zinc-100/70 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center gap-2"
                  >
                    <div className="w-full sm:flex-1 sm:min-w-0">
                      <select
                        value={row.ingredientId}
                        onChange={(e) => handleRowChange(idx, "ingredientId", e.target.value)}
                        className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-sm text-zinc-900 dark:text-zinc-100"
                        required
                      >
                        {ingredients.map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.name} (Available: {ing.currentStock} {ing.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <div className="flex-1 sm:w-28">
                        <Input
                          type="number"
                          step="any"
                          min="0.001"
                          placeholder="Portion"
                          value={row.quantity}
                          onChange={(e) => handleRowChange(idx, "quantity", e.target.value)}
                          required
                        />
                      </div>

                      <div className="w-28 sm:w-24">
                        <select
                          value={row.unit}
                          onChange={(e) => handleRowChange(idx, "unit", e.target.value as UnitOfMeasure)}
                          className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-sm text-zinc-900 dark:text-zinc-100 font-mono"
                        >
                          {(() => {
                            // only units the server can convert to this ingredient's own unit (T-111)
                            const allowed = compatibleUnits(ingredients.find((i) => i.id === row.ingredientId)?.unit)
                            const list = allowed.includes(row.unit) ? allowed : [row.unit, ...allowed]
                            return list.map((u) => <option key={u} value={u}>{u}</option>)
                          })()}
                        </select>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove this ingredient"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={rows.length === 1}
                        className="text-zinc-400 hover:text-rose-600 h-9 w-9 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rec-notes">Preparation Notes (Optional)</Label>
              <Input
                id="rec-notes"
                placeholder="e.g. Standard 1-portion serving for lunch & dinner"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {currentRecipe && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 p-3 text-sm">
                {confirmRemove ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-zinc-700 dark:text-zinc-300">Remove this recipe? The dish will stop deducting stock.</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirmRemove(false)} disabled={loading}>Keep it</Button>
                    <Button type="button" size="sm" onClick={handleRemoveRecipe} disabled={loading} className="bg-rose-600 hover:bg-rose-700 text-white">Remove recipe</Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmRemove(true)} className="text-rose-600 hover:underline underline-offset-4">
                    Remove recipe from this dish
                  </button>
                )}
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={loading}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {currentRecipe ? `Save as Version v${currentRecipe.version + 1}` : "Save Recipe (v1)"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

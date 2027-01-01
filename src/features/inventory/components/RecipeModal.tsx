import { useState, useEffect } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, selectClass } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { api, ApiError, errMsg } from "@/lib/api"
import { inr } from "@/lib/money"
import { Loader2, Plus, Trash2 } from "lucide-react"
import type { Ingredient, MenuItem, Recipe, UnitOfMeasure } from "@/types/domain"
import { amount, compatibleUnits, unitName } from "@/lib/units"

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
        setError("Pick an ingredient on every line")
        return
      }
      if (!parseFloat(r.quantity) || parseFloat(r.quantity) <= 0) {
        setError("Type how much on every line")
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
      setError(errMsg(err, "Could not save the recipe"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recipe for {menuItem.name}</DialogTitle>
          <DialogDescription>What goes into one plate, sold at {inr(menuItem.price)}. This much is taken off your stock with each order.</DialogDescription>
        </DialogHeader>

        {fetching ? (
          <p role="status" className="flex items-center justify-center gap-2 py-12 text-ink-2"><Loader2 className="h-5 w-5 animate-spin" /> Loading the recipe…</p>
        ) : loadError ? (
          <Banner tone="stop" title="This recipe could not be loaded" actions={<Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>{loadError}</Banner>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <Banner tone="stop">{error}</Banner>}
            <ul className="space-y-3">
              {rows.map((row, idx) => {
                const ing = ingredients.find((i) => i.id === row.ingredientId)
                // only units the server can convert to this ingredient's own unit (T-111)
                const allowed = compatibleUnits(ing?.unit)
                const units = allowed.includes(row.unit) ? allowed : [row.unit, ...allowed]
                return (
                  <li key={idx} className="rounded-[20px] bg-surface p-4">
                    <div className="flex items-end gap-2">
                      <Field label="Ingredient" htmlFor={`rec-ing-${idx}`} className="flex-1">
                        <select id={`rec-ing-${idx}`} value={row.ingredientId} onChange={(e) => handleRowChange(idx, "ingredientId", e.target.value)} className={selectClass} required>
                          {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                        </select>
                      </Field>
                      {rows.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label="Remove this ingredient" onClick={() => handleRemoveRow(idx)} className="mb-0.5 text-kokum"><Trash2 className="h-5 w-5" /></Button>}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <Field label="For one plate" htmlFor={`rec-qty-${idx}`}><Input id={`rec-qty-${idx}`} type="number" step="any" min="0.001" inputMode="decimal" value={row.quantity} onChange={(e) => handleRowChange(idx, "quantity", e.target.value)} required /></Field>
                      <Field label="Measured in" htmlFor={`rec-unit-${idx}`}>
                        <select id={`rec-unit-${idx}`} value={row.unit} onChange={(e) => handleRowChange(idx, "unit", e.target.value)} className={selectClass}>
                          {units.map((u) => <option key={u} value={u}>{unitName(u)}</option>)}
                        </select>
                      </Field>
                    </div>
                    {ing && <p className="mt-2 text-sm text-ink-2">{amount(ing.currentStock, ing.unit)} in stock now</p>}
                  </li>
                )
              })}
            </ul>
            <Button type="button" variant="ghost" onClick={handleAddRow} className="-ml-4"><Plus className="h-5 w-5" /> Add another ingredient</Button>

            <Field label="Note for the kitchen" optional htmlFor="rec-notes"><Input id="rec-notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

            {currentRecipe && (confirmRemove ? (
              <Banner tone="care" title="Remove this recipe?" actions={<><Button type="button" variant="ghost" onClick={() => setConfirmRemove(false)} disabled={loading}>Keep it</Button><Button type="button" variant="destructive" onClick={handleRemoveRecipe} disabled={loading}>Remove recipe</Button></>}>
                The dish stays on your menu, but it will no longer take anything off your stock.
              </Banner>
            ) : (
              <Button type="button" variant="ghost" onClick={() => setConfirmRemove(true)} className="-ml-4 text-kokum"><Trash2 className="h-5 w-5" /> Remove this recipe</Button>
            ))}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>Not now</Button>
              <Button type="submit" disabled={loading}>{loading && <Loader2 className="h-5 w-5 animate-spin" />} Save recipe</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

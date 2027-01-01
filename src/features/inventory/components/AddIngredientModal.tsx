import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, selectClass } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { unitName } from "@/lib/units"
import { Loader2 } from "lucide-react"
import type { Ingredient, UnitOfMeasure } from "@/types/domain"

const UNITS: { label: string; value: UnitOfMeasure }[] = [
  { label: "Kilogram (kg)", value: "KG" },
  { label: "Gram (g)", value: "GRAM" },
  { label: "Litre", value: "LITRE" },
  { label: "Millilitre (ml)", value: "ML" },
  { label: "Piece", value: "PIECE" },
  { label: "Packet", value: "PACKET" },
]

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  onIngredientAdded: (ingredient: Ingredient) => void
}

export function AddIngredientModal({
  open,
  onOpenChange,
  restaurantId,
  onIngredientAdded,
}: Props) {
  const [name, setName] = useState("")
  const [sku, setSku] = useState("")
  const [unit, setUnit] = useState<UnitOfMeasure>("KG")
  const [openingStock, setOpeningStock] = useState("")
  const [minimumStock, setMinimumStock] = useState("")
  const [costPerUnit, setCostPerUnit] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError("Type the name of the ingredient")
      return
    }

    setLoading(true)
    setError(null)

    try {
      const created = await api.inventory.createIngredient({
        restaurantId,
        name: name.trim(),
        sku: sku.trim() || undefined,
        unit,
        openingStock: parseFloat(openingStock) || 0,
        minimumStock: parseFloat(minimumStock) || 0,
        costPerUnit: parseFloat(costPerUnit) || 0,
      })

      onIngredientAdded(created)
      onOpenChange(false)
      setName("")
      setSku("")
      setUnit("KG")
      setOpeningStock("")
      setMinimumStock("")
      setCostPerUnit("")
    } catch (err) {
      setError(errMsg(err, "Could not add the ingredient"))
    } finally {
      setLoading(false)
    }
  }

  const number = { type: "number", step: "any", min: "0", inputMode: "decimal", placeholder: "0" } as const
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an ingredient</DialogTitle>
          <DialogDescription>Pangat counts it down as orders come in, and tells you before it runs out.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Banner tone="stop">{error}</Banner>}
          <Field label="Name" htmlFor="ing-name"><Input id="ing-name" placeholder="Paneer, butter, basmati rice…" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:gap-4">
            <Field label="Measured in" htmlFor="ing-unit">
              <select id="ing-unit" value={unit} onChange={(e) => setUnit(e.target.value as UnitOfMeasure)} className={selectClass}>
                {UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </select>
            </Field>
            <Field label="In stock now" htmlFor="ing-opening"><Input id="ing-opening" {...number} value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} /></Field>
            <Field label="Warn me at" htmlFor="ing-min" hint={`In ${unitName(unit, 2)}`}><Input id="ing-min" {...number} value={minimumStock} onChange={(e) => setMinimumStock(e.target.value)} /></Field>
            <Field label={`Cost for 1 ${unitName(unit)} (₹)`} htmlFor="ing-cost" hint="Used to work out what a dish costs you"><Input id="ing-cost" {...number} value={costPerUnit} onChange={(e) => setCostPerUnit(e.target.value)} /></Field>
          </div>
          <Field label="Your own code" optional htmlFor="ing-sku"><Input id="ing-sku" placeholder="PAN-01" value={sku} onChange={(e) => setSku(e.target.value)} /></Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>Not now</Button>
            <Button type="submit" disabled={loading}>{loading && <Loader2 className="h-5 w-5 animate-spin" />} Add ingredient</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

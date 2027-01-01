import { useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, selectClass } from "@/components/ui/field"
import { Banner } from "@/components/ui/status"
import { api, errMsg } from "@/lib/api"
import { inr } from "@/lib/money"
import { unitName } from "@/lib/units"
import { Loader2, Plus, Trash2 } from "lucide-react"
import type { Ingredient } from "@/types/domain"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  ingredients: Ingredient[]
  onStockReceived: (updatedIngredients: Ingredient[]) => void
}

interface ItemRow {
  ingredientId: string
  quantity: string
  costPerUnit: string
  notes: string
}

export function ReceiveStockModal({
  open,
  onOpenChange,
  restaurantId,
  ingredients,
  onStockReceived,
}: Props) {
  const [supplierName, setSupplierName] = useState("")
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [rows, setRows] = useState<ItemRow[]>([
    { ingredientId: ingredients[0]?.id || "", quantity: "1", costPerUnit: "", notes: "" },
  ])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The list may have been empty (or an ingredient archived) since the lines were made: each line gets one that can be received
  useOnChange(open, (isOpen) => {
    if (!isOpen) return
    setError(null)
    setRows((prev) => prev.map((r) => (ingredients.some((i) => i.id === r.ingredientId) ? r : { ...r, ingredientId: ingredients[0]?.id || "" })))
  })

  const handleAddRow = () => {
    setRows([
      ...rows,
      { ingredientId: ingredients[0]?.id || "", quantity: "1", costPerUnit: "", notes: "" },
    ])
  }

  const handleRemoveRow = (index: number) => {
    if (rows.length === 1) return
    setRows(rows.filter((_, idx) => idx !== index))
  }

  const handleRowChange = (index: number, field: keyof ItemRow, value: string) => {
    const updated = [...rows]
    updated[index] = { ...updated[index], [field]: value }
    setRows(updated)
  }

  const totalValue = rows.reduce((sum, r) => {
    const qty = parseFloat(r.quantity) || 0
    const cost = parseFloat(r.costPerUnit) || 0
    return sum + qty * cost
  }, 0)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validate rows
    for (const r of rows) {
      if (!r.ingredientId) {
        setError("Pick an ingredient on every line")
        return
      }
      if (!parseFloat(r.quantity) || parseFloat(r.quantity) <= 0) {
        setError("Type how much came on every line")
        return
      }
    }

    setLoading(true)
    setError(null)

    try {
      const res = await api.inventory.receiveStock({
        restaurantId,
        supplierName: supplierName.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        items: rows.map((r) => ({
          ingredientId: r.ingredientId,
          quantity: parseFloat(r.quantity),
          costPerUnit: r.costPerUnit ? parseFloat(r.costPerUnit) : undefined,
          notes: r.notes.trim() || undefined,
        })),
      })

      onStockReceived(res.updatedIngredients)
      onOpenChange(false)
      setSupplierName("")
      setInvoiceNumber("")
      setRows([{ ingredientId: ingredients[0]?.id || "", quantity: "1", costPerUnit: "", notes: "" }])
    } catch (err) {
      setError(errMsg(err, "Could not save the delivery"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Receive a delivery</DialogTitle>
          <DialogDescription>What came in is added to what you have.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Banner tone="stop">{error}</Banner>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Supplier" optional htmlFor="sup-name"><Input id="sup-name" placeholder="Shree Dairy" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} /></Field>
            <Field label="Bill number" optional htmlFor="sup-inv"><Input id="sup-inv" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} /></Field>
          </div>

          <ul className="space-y-3">
            {rows.map((row, idx) => {
              const unit = ingredients.find((i) => i.id === row.ingredientId)?.unit
              return (
                <li key={idx} className="space-y-3 rounded-[20px] bg-surface p-4">
                  <div className="flex items-end gap-2">
                    <Field label="Ingredient" htmlFor={`rcv-ing-${idx}`} className="flex-1">
                      <select id={`rcv-ing-${idx}`} value={row.ingredientId} onChange={(e) => handleRowChange(idx, "ingredientId", e.target.value)} className={selectClass} required>
                        {ingredients.map((ing) => <option key={ing.id} value={ing.id}>{ing.name}</option>)}
                      </select>
                    </Field>
                    {rows.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label="Remove this line" onClick={() => handleRemoveRow(idx)} className="mb-0.5 text-kokum"><Trash2 className="h-5 w-5" /></Button>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={unit ? `Amount, in ${unitName(unit, 2)}` : "Amount"} htmlFor={`rcv-qty-${idx}`}><Input id={`rcv-qty-${idx}`} type="number" step="any" min="0.001" inputMode="decimal" value={row.quantity} onChange={(e) => handleRowChange(idx, "quantity", e.target.value)} required /></Field>
                    <Field label={unit ? `Cost for 1 ${unitName(unit)}` : "Cost"} htmlFor={`rcv-cost-${idx}`}><Input id={`rcv-cost-${idx}`} type="number" step="any" min="0" inputMode="decimal" placeholder="₹" value={row.costPerUnit} onChange={(e) => handleRowChange(idx, "costPerUnit", e.target.value)} /></Field>
                  </div>
                  <Input aria-label="Note for this line" placeholder="Note, if any" value={row.notes} onChange={(e) => handleRowChange(idx, "notes", e.target.value)} />
                </li>
              )
            })}
          </ul>
          <Button type="button" variant="ghost" onClick={handleAddRow} className="-ml-4"><Plus className="h-5 w-5" /> Add another line</Button>

          {totalValue > 0 && <p className="flex items-baseline justify-between text-base"><span>Bill total</span><b className="font-heading text-[22px] font-semibold tabular-nums">{inr(totalValue)}</b></p>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>Not now</Button>
            <Button type="submit" disabled={loading}>{loading && <Loader2 className="h-5 w-5 animate-spin" />} Add to stock</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

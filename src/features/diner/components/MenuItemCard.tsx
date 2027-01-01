import { memo } from "react"
import { Plus, Star } from "lucide-react"
import { cn } from "@/lib/utils"
import type { MenuItem } from "@/types/domain"
import { DishPlate } from "@/components/food/DishPlate"
import { VegMark } from "@/components/food/VegMark"
import { Button } from "@/components/ui/button"
import { Stepper } from "@/components/ui/stepper"
import { StatusBadge } from "@/components/ui/status"
import { MAX_LINE_QTY, useCartStore } from "@/stores/useCartStore"

interface MenuItemCardProps {
  item: MenuItem
  isOutOfStock?: boolean
  /** The outlet is paused or closed: show the dish but do not allow adding it */
  orderingClosed?: boolean
  /** This link can show the menu but not order from it: no button at all */
  browseOnly?: boolean
  onAdd: (item: MenuItem) => void
}

const price = (n: number) => `₹${Number.isInteger(Number(n)) ? Number(n) : Number(n).toFixed(2)}`

/** Add, then a stepper once the dish is in the order. A dish with choices always opens its choices, so it only shows how many are in. */
function AddControl({ item, onAdd }: { item: MenuItem; onAdd: (item: MenuItem) => void }) {
  const count = useCartStore((s) => s.entries.reduce((n, e) => (e.menuItemId === item.id ? n + e.quantity : n), 0))
  const only = useCartStore((s) => {
    const lines = s.entries.filter((e) => e.menuItemId === item.id)
    return lines.length === 1 ? lines[0]._localId : null
  })
  const less = useCartStore((s) => s.decrementItem)
  const addLabel = `Add ${item.name} to order`

  if (count > 0 && only && item.modifiers.length === 0) {
    return <Stepper value={count} onLess={() => less(only)} onMore={() => onAdd(item)} moreDisabled={count >= MAX_LINE_QTY} lessLabel={`Remove one ${item.name}`} moreLabel={addLabel} />
  }
  return (
    <span className="flex items-center gap-2.5">
      {count > 0 && <span className="text-sm text-ink-2 tabular-nums">{count} added</span>}
      <Button type="button" variant="secondary" onClick={() => onAdd(item)} aria-label={addLabel} className="touch-manipulation px-4">
        <Plus className="h-[18px] w-[18px]" />
        Add
      </Button>
    </span>
  )
}

function MenuItemCardBase({ item, isOutOfStock = false, orderingClosed = false, browseOnly = false, onAdd }: MenuItemCardProps) {
  const available = item.isAvailable && !isOutOfStock
  return (
    <article className="flex gap-3.5 rounded-3xl bg-surface-low p-3.5">
      <DishPlate name={item.name} className={cn("mt-0.5", !available && "opacity-45 grayscale")} />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className={cn("break-words text-[17px] font-semibold leading-[22px] text-ink", !available && "text-ink-2")}>
          <VegMark veg={item.isVeg} className="mr-1.5 inline-block -translate-y-px align-[-2px]" />
          {item.name}
        </h3>
        {item.description && <p className="mt-0.5 line-clamp-2 break-words text-[15px] leading-5 text-ink-2">{item.description}</p>}
        {item.isPopular && available && (
          <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-on-haldi-soft">
            <Star className="h-3.5 w-3.5 fill-haldi text-haldi" aria-hidden />
            Popular
          </p>
        )}
        <div className="mt-auto flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5">
          <span className={cn("font-heading text-lg font-semibold tabular-nums text-ink", !available && "text-ink-2")}>{price(item.price)}</span>
          {!available ? <StatusBadge tone="quiet">Sold out</StatusBadge> : orderingClosed || browseOnly ? null : <AddControl item={item} onAdd={onAdd} />}
        </div>
      </div>
    </article>
  )
}

// onAdd only closes over props already compared here, so a new function identity never needs a re-render
export const MenuItemCard = memo(
  MenuItemCardBase,
  (a, b) => a.item === b.item && a.isOutOfStock === b.isOutOfStock && a.orderingClosed === b.orderingClosed && a.browseOnly === b.browseOnly,
)

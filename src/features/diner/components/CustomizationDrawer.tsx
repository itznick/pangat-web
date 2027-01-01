import { useState } from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { DishPlate } from "@/components/food/DishPlate"
import { Stepper } from "@/components/ui/stepper"
import { ChoiceMark, choiceRow } from "@/components/ui/choice"
import { CloseButton } from "@/components/ui/close-button"
import { Drawer, DrawerHeader, DrawerTitle, DrawerContent, DrawerFooter } from "@/components/ui/drawer"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { inr } from "@/lib/money"
import { MAX_LINE_QTY } from "@/stores/useCartStore"
import type { MenuItem, Modifier, SelectedModifier } from "@/types/domain"

interface CustomizationDrawerProps {
  item: MenuItem | null
  open: boolean
  onClose: () => void
  onConfirm: (modifiers: SelectedModifier[], notes: string, quantity: number) => void
}

export function CustomizationDrawer({ item, open, onClose, onConfirm }: CustomizationDrawerProps) {
  const [selectedSingle, setSelectedSingle] = useState<Record<string, string>>({})
  const [selectedMulti, setSelectedMulti] = useState<Record<string, Set<string>>>({})
  const [notes, setNotes] = useState("")
  const [quantity, setQuantity] = useState(1)

  // Start fresh every time the sheet opens (stale picks from a dismissed sheet must not leak into the next item)
  useOnChange(`${open}|${item?.id}`, () => {
    if (open) {
      setSelectedSingle({})
      setSelectedMulti({})
      setNotes("")
      setQuantity(1)
    }
  })

  if (!item) return null

  // Same rule as the server: every required group needs an answer, choose-one or not
  const isAnswered = (g: Modifier) => (g.type === "SINGLE" ? Boolean(selectedSingle[g.id]) : (selectedMulti[g.id]?.size ?? 0) > 0)
  const missingRequired = item.modifiers.find((g) => g.isRequired && g.options.length > 0 && !isAnswered(g))

  const getModifierPrice = (): number => {
    let total = 0
    item.modifiers.forEach((group) => {
      if (group.type === "SINGLE") {
        const optName = selectedSingle[group.id]
        if (optName) {
          const opt = group.options.find((o) => o.name === optName)
          if (opt) total += opt.price
        }
      } else {
        const selected = selectedMulti[group.id]
        if (selected) {
          group.options.forEach((opt) => {
            if (selected.has(opt.name)) total += opt.price
          })
        }
      }
    })
    return total
  }

  const totalPrice = (item.price + getModifierPrice()) * quantity

  const handleConfirm = () => {
    if (missingRequired) return

    const modifiers: SelectedModifier[] = []
    item.modifiers.forEach((group) => {
      if (group.type === "SINGLE") {
        const optName = selectedSingle[group.id]
        if (optName) {
          const opt = group.options.find((o) => o.name === optName)
          if (opt) {
            modifiers.push({
              name: opt.name,
              price: opt.price,
              modifierId: group.id,
            })
          }
        }
      } else {
        const selected = selectedMulti[group.id]
        if (selected) {
          group.options.forEach((opt) => {
            if (selected.has(opt.name)) {
              modifiers.push({
                name: opt.name,
                price: opt.price,
                modifierId: group.id,
              })
            }
          })
        }
      }
    })

    onConfirm(modifiers, notes, quantity)
    // Reset state
    setSelectedSingle({})
    setSelectedMulti({})
    setNotes("")
    setQuantity(1)
  }

  const toggleMulti = (groupId: string, optionName: string) => {
    setSelectedMulti((prev) => {
      const current = new Set(prev[groupId] || [])
      if (current.has(optionName)) current.delete(optionName)
      else current.add(optionName)
      return { ...prev, [groupId]: current }
    })
  }

  const money = (n: number) => `₹${Number.isInteger(Number(n)) ? Number(n) : Number(n).toFixed(2)}`

  return (
    <Drawer open={open} onClose={onClose} className="flex max-h-[92dvh] flex-col">
      <DrawerHeader className="shrink-0">
        <div className="flex items-start gap-3.5">
          <DishPlate name={item.name} className="[@media(max-height:500px)]:hidden" />
          <div className="min-w-0 flex-1 break-words">
            <DrawerTitle>{item.name}</DrawerTitle>
            {item.description && <p className="mt-0.5 line-clamp-2 text-[15px] leading-5 text-ink-2">{item.description}</p>}
            <p className="mt-1 font-heading text-lg font-semibold tabular-nums">{money(item.price)}</p>
          </div>
          <CloseButton onClick={onClose} />
        </div>
      </DrawerHeader>

      <DrawerContent className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-3 pt-2">
        {[...item.modifiers].sort((a, b) => Number(b.isRequired) - Number(a.isRequired)).map((group) => (
          <ModifierGroupSection
            key={group.id}
            group={group}
            selectedSingle={selectedSingle}
            selectedMulti={selectedMulti}
            onSingleChange={(groupId, optionName) =>
              setSelectedSingle((prev) => ({ ...prev, [groupId]: optionName }))
            }
            onMultiToggle={toggleMulti}
          />
        ))}

        <div>
          <label htmlFor="chef-note" className="mb-2 block text-base font-semibold">
            Note for the kitchen <span className="font-normal text-ink-2">(optional)</span>
          </label>
          <Textarea id="chef-note" placeholder="Less salt, no onions…" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[72px]" />
        </div>
      </DrawerContent>

      <DrawerFooter className="shrink-0 pb-6 sm:pb-5">
        {/* Quantity and Add on one row, so a phone held sideways keeps room for the options above */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Stepper
            value={quantity}
            className="h-14"
            onLess={() => setQuantity(Math.max(1, quantity - 1))}
            onMore={() => setQuantity(Math.min(MAX_LINE_QTY, quantity + 1))}
            lessDisabled={quantity <= 1}
            moreDisabled={quantity >= MAX_LINE_QTY}
            lessLabel="Decrease quantity"
            moreLabel="Increase quantity"
          />
          <Button
            size="lg"
            // not the button's own disabled colours: this text tells the guest what is still missing, so it must stay readable in both themes
            className={cn("min-w-0 grow basis-40 touch-manipulation whitespace-normal leading-tight", missingRequired && "bg-surface-high text-ink disabled:bg-surface-high disabled:text-ink disabled:opacity-100")}
            onClick={handleConfirm}
            disabled={Boolean(missingRequired)}
          >
            {missingRequired ? askFor(missingRequired.name) : `Add ${quantity}. ${money(totalPrice)}`}
          </Button>
        </div>
      </DrawerFooter>
    </Drawer>
  )
}

/** "How spicy?" reads "Choose how spicy to continue" */
function askFor(group: string) {
  const name = group.trim().replace(/\?+$/, "")
  const words = /^.[a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name
  return /^(choose|select|pick)\b/i.test(name) ? `${name} to continue` : `Choose ${words} to continue`
}

// ─────────────────────────────────────────────────────────────────────────────
// Modifier Group Section (internal)
// ─────────────────────────────────────────────────────────────────────────────

interface ModifierGroupSectionProps {
  group: Modifier
  selectedSingle: Record<string, string>
  selectedMulti: Record<string, Set<string>>
  onSingleChange: (groupId: string, optionName: string) => void
  onMultiToggle: (groupId: string, optionName: string) => void
}

function ModifierGroupSection({
  group,
  selectedSingle,
  selectedMulti,
  onSingleChange,
  onMultiToggle,
}: ModifierGroupSectionProps) {
  return (
    <div role="group" aria-label={group.name}>
      <h4 className="mb-2 text-base font-semibold">
        {group.name}{" "}
        <span className="font-normal text-ink-2">{group.type === "SINGLE" ? "Choose one" : group.isRequired ? "Choose at least one" : "Choose any"}{group.isRequired ? "" : ". Optional"}</span>
      </h4>
      <div className="space-y-2">
        {group.options.map((option) => {
          const isSelected =
            group.type === "SINGLE"
              ? selectedSingle[group.id] === option.name
              : selectedMulti[group.id]?.has(option.name) ?? false

          return (
            <button
              key={option.name}
              type="button"
              aria-pressed={isSelected}
              onClick={() =>
                group.type === "SINGLE"
                  ? onSingleChange(group.id, option.name)
                  : onMultiToggle(group.id, option.name)
              }
              className={choiceRow(isSelected)}
            >
              <ChoiceMark on={isSelected} many={group.type !== "SINGLE"} />
              <span className="min-w-0 flex-1 break-words text-base">{option.name}</span>
              {option.price > 0 && <span className="shrink-0 text-base font-semibold tabular-nums">+{inr(option.price)}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

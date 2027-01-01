import { useMemo, useState } from "react"
import { Search } from "lucide-react"
import { CloseButton } from "@/components/ui/close-button"
import { DishPlate } from "@/components/food/DishPlate"
import { Drawer, DrawerHeader, DrawerTitle, DrawerContent } from "@/components/ui/drawer"
import { Switch } from "@/components/ui/switch"
import { useKdsStore } from "@/stores/useKdsStore"
import { cn } from "@/lib/utils"

interface OutOfStockDrawerProps {
  open: boolean
  onClose: () => void
}

export function OutOfStockDrawer({ open, onClose }: OutOfStockDrawerProps) {
  const outOfStockIds = useKdsStore((s) => s.outOfStockIds)
  const toggleOutOfStock = useKdsStore((s) => s.toggleOutOfStock)
  // the kitchen's own copy of the menu: a chef who signs in straight to this screen never loads the admin app
  const menuItems = useKdsStore((s) => s.menuItems)
  const categoryNameMap = useKdsStore((s) => s.categoryNames)
  const [query, setQuery] = useState("")

  const q = query.trim().toLowerCase()
  const shown = useMemo(
    // menu order is kept: a row that jumps away the moment it is toggled would be tapped by mistake
    () => menuItems.filter((i) => !q || i.name.toLowerCase().includes(q) || (categoryNameMap[i.categoryId] || "").toLowerCase().includes(q)),
    [menuItems, q, categoryNameMap],
  )

  return (
    <Drawer open={open} onClose={onClose} className="flex max-h-[85dvh] flex-col">
      <DrawerHeader className="shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div>
            <DrawerTitle>Sold out</DrawerTitle>
            <p className="text-[15px] leading-5 text-ink-2">Switch a dish off when it runs out. Guests see it at once.</p>
          </div>
          <CloseButton onClick={onClose} />
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes…" aria-label="Search dishes" className="h-14 w-full rounded-[14px] pl-12 pr-4 text-base placeholder:text-ink-2" />
        </div>
      </DrawerHeader>

      <DrawerContent className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 pt-2">
        {menuItems.length === 0 ? (
          <p className="py-10 text-center text-base text-ink-2">No dishes loaded yet. Check the connection and try again.</p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-base text-ink-2">No dish matches “{query}”.</p>
        ) : (
          <div className="divide-y divide-line">
            {shown.map((item) => {
              const soldOut = outOfStockIds.has(item.id)
              return (
                <div key={item.id} className="flex min-h-[72px] items-center gap-3 py-2">
                  <DishPlate name={item.name} className={cn("h-12 w-12", soldOut && "opacity-45 grayscale")} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[17px] font-semibold leading-[22px]">{item.name}</p>
                    <p className={cn("text-[15px] leading-5", soldOut ? "font-semibold text-kokum" : "text-ink-2")}>{soldOut ? "Sold out" : categoryNameMap[item.categoryId] || "On the menu"}</p>
                  </div>
                  <Switch
                    checked={!soldOut}
                    aria-label={`${item.name}: ${soldOut ? "out of stock, switch on to make available" : "in stock, switch off to mark sold out"}`}
                    onCheckedChange={() => toggleOutOfStock(item.id)}
                  />
                </div>
              )
            })}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  )
}

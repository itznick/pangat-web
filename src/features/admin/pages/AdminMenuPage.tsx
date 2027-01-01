import { inr } from "@/lib/money"
import { toast } from "@/components/ui/toast"
import { errMsg } from "@/lib/api"
import { useState, useMemo } from "react"
import { PageHeader } from "@/components/console/PageHeader"
import { FilterChips } from "@/components/ui/chips"
import { EmptyState } from "@/components/ui/empty"
import { ToneShape } from "@/components/ui/status"
import { DishPlate } from "@/components/food/DishPlate"
import { VegMark } from "@/components/food/VegMark"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select } from "@/components/ui/select"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { MenuImportDialog } from "../components/MenuImportDialog"
import { FileUp, Pencil, Plus, Search, Star, Trash2, UtensilsCrossed, X } from "lucide-react"
import { cn } from "@/lib/utils"
import type { MenuItem, Modifier, ModifierOption } from "@/types/domain"

interface ModifierBuilderProps {
  modifiers: Modifier[]
  onChange: (modifiers: Modifier[]) => void
}

function ModifierBuilder({ modifiers, onChange }: ModifierBuilderProps) {
  const addGroup = () => {
    const newGroup: Modifier = {
      id: `mod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: "",
      type: "SINGLE",
      isRequired: false,
      options: [
        { name: "Regular", price: 0 },
        { name: "Large", price: 30 },
      ],
    }
    onChange([...modifiers, newGroup])
  }

  const removeGroup = (index: number) => {
    onChange(modifiers.filter((_, i) => i !== index))
  }

  const updateGroup = (index: number, updated: Partial<Modifier>) => {
    onChange(
      modifiers.map((m, i) => (i === index ? { ...m, ...updated } : m))
    )
  }

  const addOption = (groupIndex: number) => {
    const group = modifiers[groupIndex]
    const nextOptions: ModifierOption[] = [...group.options, { name: "", price: 0 }]
    updateGroup(groupIndex, { options: nextOptions })
  }

  const updateOption = (groupIndex: number, optIndex: number, field: keyof ModifierOption, val: string | number) => {
    const group = modifiers[groupIndex]
    const nextOptions = group.options.map((opt, i) =>
      i === optIndex ? { ...opt, [field]: val } : opt
    )
    updateGroup(groupIndex, { options: nextOptions })
  }

  const removeOption = (groupIndex: number, optIndex: number) => {
    const group = modifiers[groupIndex]
    const nextOptions = group.options.filter((_, i) => i !== optIndex)
    updateGroup(groupIndex, { options: nextOptions })
  }

  return (
    <section className="space-y-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-heading text-lg font-semibold leading-6">Choices</h3>
          <p className="text-sm leading-5 text-ink-2">Sizes, spice, things to add</p>
        </div>
        <Button type="button" variant="secondary" onClick={addGroup}><Plus className="h-[18px] w-[18px]" /> Add a choice</Button>
      </div>

      {modifiers.map((group, gIdx) => (
        <div key={group.id || gIdx} className="space-y-3 rounded-[20px] bg-surface-mid p-4">
          <div className="flex items-start gap-2">
            <Input aria-label="What the guest chooses" placeholder="How spicy? Which size?" value={group.name} onChange={(e) => updateGroup(gIdx, { name: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="mt-0.5 shrink-0 text-ink-2" onClick={() => removeGroup(gIdx)} aria-label={`Remove ${group.name || "this choice"}`} title="Remove"><Trash2 className="h-5 w-5" /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <select aria-label="How many can they pick" value={group.type} onChange={(e) => updateGroup(gIdx, { type: e.target.value as 'SINGLE' | 'MULTIPLE' })} className="h-11 rounded-[14px] px-3 text-[15px] font-semibold">
              <option value="SINGLE">Pick one</option>
              <option value="MULTIPLE">Pick any number</option>
            </select>
            <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold"><Switch checked={group.isRequired} onCheckedChange={(v) => updateGroup(gIdx, { isRequired: v })} aria-label="Guests must choose" /> Guests must choose</label>
          </div>
          <ul className="space-y-2">
            {group.options.map((opt, oIdx) => (
              <li key={oIdx} className="flex items-center gap-2">
                <Input aria-label="Option" placeholder="Large, extra pav" value={opt.name} onChange={(e) => updateOption(gIdx, oIdx, 'name', e.target.value)} />
                <span className="shrink-0 text-[15px] text-ink-2">+₹</span>
                <Input type="number" inputMode="decimal" aria-label={`Extra price for ${opt.name || "this option"}`} value={opt.price} onChange={(e) => updateOption(gIdx, oIdx, 'price', parseFloat(e.target.value) || 0)} className="w-24 shrink-0" />
                <Button type="button" variant="ghost" size="icon" className="shrink-0 text-ink-2" onClick={() => removeOption(gIdx, oIdx)} aria-label={`Remove ${opt.name || "this option"}`}><X className="h-5 w-5" /></Button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" className="px-3" onClick={() => addOption(gIdx)}><Plus className="h-[18px] w-[18px]" /> Add an option</Button>
        </div>
      ))}
    </section>
  )
}

interface DishForm { name: string; description: string; price: string | number; categoryId: string; isVeg: boolean; modifiers: Modifier[] }

/** The same fields whether a dish is being added or changed. The picture is drawn from the name. */
function DishFields<T extends DishForm>({ dish, onChange, categories, parsePrice }: { dish: T; onChange: (d: T) => void; categories: { value: string; label: string }[]; parsePrice?: boolean }) {
  const label = "mb-1.5 block text-[15px] font-semibold"
  return (
    <div className="space-y-4">
      <div className="flex items-end gap-4">
        <DishPlate name={dish.name} className="h-[72px] w-[72px]" />
        <div className="min-w-0 flex-1">
          <label htmlFor="dish-name" className={label}>Name</label>
          <Input id="dish-name" placeholder="Misal Pav" value={dish.name} onChange={(e) => onChange({ ...dish, name: e.target.value })} />
        </div>
      </div>
      <div>
        <label htmlFor="dish-about" className={label}>What is in it <span className="font-normal text-ink-2">(optional)</span></label>
        <Input id="dish-about" placeholder="Sprouted moth beans, spicy rassa, farsan, pav" value={dish.description} onChange={(e) => onChange({ ...dish, description: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:gap-4">
        <div>
          <label htmlFor="dish-price" className={label}>Price (₹)</label>
          <Input id="dish-price" type="number" inputMode="decimal" placeholder="120" value={dish.price} onChange={(e) => onChange({ ...dish, price: parsePrice ? parseFloat(e.target.value) || 0 : e.target.value })} />
        </div>
        <div>
          <p className={label}>Category</p>
          <Select value={dish.categoryId} onValueChange={(v) => onChange({ ...dish, categoryId: v })} options={categories} />
        </div>
      </div>
      <div role="group" aria-label="Veg or non-veg" className="flex gap-2">
        {[true, false].map((veg) => (
          <button key={String(veg)} type="button" aria-pressed={dish.isVeg === veg} onClick={() => onChange({ ...dish, isVeg: veg })} className={cn("inline-flex min-h-12 flex-1 items-center justify-center gap-2.5 px-4 text-[15px] font-semibold", dish.isVeg === veg ? "rounded-full bg-mist text-on-mist" : "edge rounded-[14px] hover:bg-surface-mid")}>
            <VegMark veg={veg} /> {veg ? "Veg" : "Non-veg"}
          </button>
        ))}
      </div>
      <ModifierBuilder modifiers={dish.modifiers} onChange={(modifiers) => onChange({ ...dish, modifiers })} />
    </div>
  )
}

export function AdminMenuPage() {
  const menuItems = useAdminStore((s) => s.menuItems)
  const menuLoading = useAdminStore((s) => s.isLoading)
  const menuLoadFailed = useAdminStore((s) => s.menuLoadFailed)
  const categories = useAdminStore((s) => s.categories)
  const categoryNameMap = useAdminStore((s) => s.categoryNameMap)
  const toggleMenuAvailability = useAdminStore((s) => s.toggleMenuAvailability)
  const updateMenuPrice = useAdminStore((s) => s.updateMenuPrice)
  const addMenuItem = useAdminStore((s) => s.addMenuItem)
  const updateMenuItem = useAdminStore((s) => s.updateMenuItem)
  const addCategory = useAdminStore((s) => s.addCategory)
  const renameCategory = useAdminStore((s) => s.renameCategory)
  const deleteCategory = useAdminStore((s) => s.deleteCategory)
  const deleteMenuItem = useAdminStore((s) => s.deleteMenuItem)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [confirmDeleteDish, setConfirmDeleteDish] = useState(false)
  const [busyAction, setBusyAction] = useState(false)

  const categoryOpts = useMemo(
    () => categories.map((c) => ({ value: c.id, label: c.name })),
    [categories]
  )

  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const outletId = useAuthStore((s) => s.currentOutlet?.id)
  const outletSlug = useAuthStore((s) => s.currentOutlet?.slug)
  const [showCategoryDialog, setShowCategoryDialog] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [isSubmittingCategory, setIsSubmittingCategory] = useState(false)

  const [editingDish, setEditingDish] = useState<MenuItem | null>(null)
  const [editingPrice, setEditingPrice] = useState<{ id: string; value: string } | null>(null)

  const [newDish, setNewDish] = useState<{
    name: string
    description: string
    price: string
    categoryId: string
    isVeg: boolean
    imageUrl: string
    modifiers: Modifier[]
  }>({
    name: "",
    description: "",
    price: "",
    categoryId: categories[0]?.id || "",
    isVeg: true,
    imageUrl: "🍽️",
    modifiers: [],
  })

  const filtered = menuItems.filter((item) => {
    const matchSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase())
    const matchCategory = categoryFilter === "all" || item.categoryId === categoryFilter
    return matchSearch && matchCategory
  })

  // An empty list has four different reasons; say the real one
  const emptyMenu = menuItems.length > 0
    ? { title: "Nothing matches", text: "No dish matches your search or category." }
    : menuLoading
      ? { title: "Loading your menu…", text: "" }
      : menuLoadFailed
        ? { title: "Your menu could not be loaded", text: "Nothing has been deleted. Check your connection and refresh the page." }
        : { title: "No dishes yet", text: "Add your first dish, or bring your whole menu in from a sheet (CSV)." }

  const handleSavePrice = (id: string) => {
    if (!editingPrice || editingPrice.id !== id) return
    const price = parseFloat(editingPrice.value)
    if (!isNaN(price) && price > 0) {
      updateMenuPrice(id, Math.round(price * 100) / 100)
    } else {
      // T-069: say why the price did not change instead of silently restoring it
      toast.error("Price must be more than ₹0. The old price was kept.")
    }
    setEditingPrice(null)
  }

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) return
    setIsSubmittingCategory(true)
    try {
      const created = await addCategory(newCategoryName.trim())
      setNewCategoryName("")
      setShowCategoryDialog(false)
      if (created?.id && !newDish.categoryId) {
        setNewDish((d) => ({ ...d, categoryId: created.id }))
      }
    } catch (err) {
      toast.error(errMsg(err, "Could not add the category"))
    } finally {
      setIsSubmittingCategory(false)
    }
  }

  /** The server refuses an add-on group or choice without a name: say so in plain words, with the form still open */
  const unnamedAddOn = (mods: Modifier[]) => {
    const bad = mods.some((m) => !m.name.trim() || m.options.some((o) => !o.name.trim()))
    if (bad) toast.error("Give every add-on group and every choice in it a name, or remove the empty ones.")
    return bad
  }

  const handleCreateDish = async () => {
    if (!newDish.name.trim() || !newDish.price || unnamedAddOn(newDish.modifiers)) return
    const createdItem: MenuItem = {
      id: `item-${Date.now()}`,
      categoryId: newDish.categoryId || (categories[0]?.id ?? "cat-01"),
      name: newDish.name,
      description: newDish.description,
      price: parseFloat(newDish.price) || 0,
      isVeg: newDish.isVeg,
      isAvailable: true,
      imageUrl: newDish.imageUrl || "🍽️",
      modifiers: newDish.modifiers || [],
    }
    setBusyAction(true)
    try {
      await addMenuItem(createdItem)
    } catch (err) {
      toast.error(errMsg(err, "Could not save the new dish"))
      return
    } finally {
      setBusyAction(false)
    }
    setShowAddDialog(false)
    setNewDish({
      name: "",
      description: "",
      price: "",
      categoryId: categories[0]?.id ?? "",
      isVeg: true,
      imageUrl: "🍽️",
      modifiers: [],
    })
  }

  const handleSaveEditedDish = async () => {
    if (!editingDish || !editingDish.name.trim() || unnamedAddOn(editingDish.modifiers || [])) return
    setBusyAction(true)
    try {
      await updateMenuItem(editingDish)
    } catch (err) {
      toast.error(errMsg(err, "Could not save the dish"))
      return
    } finally {
      setBusyAction(false)
    }
    setEditingDish(null)
    setConfirmDeleteDish(false)
  }

  const handleDeleteDish = async () => {
    if (!editingDish) return
    setBusyAction(true)
    try {
      await deleteMenuItem(editingDish.id)
      toast.success(`${editingDish.name} deleted`)
      setEditingDish(null)
      setConfirmDeleteDish(false)
    } catch (err) {
      toast.error(errMsg(err, "Could not delete the dish"))
    } finally {
      setBusyAction(false)
    }
  }

  const handleRenameCategory = async () => {
    if (!renaming || !renaming.name.trim()) return
    setBusyAction(true)
    try {
      await renameCategory(renaming.id, renaming.name.trim())
      setRenaming(null)
    } catch (err) {
      toast.error(errMsg(err, "Could not rename the category"))
    } finally {
      setBusyAction(false)
    }
  }

  const handleDeleteCategory = async (id: string, name: string) => {
    setBusyAction(true)
    try {
      await deleteCategory(id)
      if (categoryFilter === id) setCategoryFilter("all")
      toast.success(`Category “${name}” deleted`)
    } catch (err) {
      toast.error(errMsg(err, "Could not delete the category"))
    } finally {
      setBusyAction(false)
    }
  }

  const startAdding = () => {
    if (!newDish.categoryId && categories.length > 0) setNewDish((d) => ({ ...d, categoryId: categories[0].id }))
    setShowAddDialog(true)
  }
  const soldOut = menuItems.filter((m) => !m.isAvailable).length

  return (
    <div className="flex h-full flex-col overflow-auto bg-surface text-ink">
      <PageHeader
        title="Menu"
        sub={menuItems.length > 0 && <span>{menuItems.length} {menuItems.length === 1 ? "dish" : "dishes"} in {categories.length} {categories.length === 1 ? "category" : "categories"}{soldOut > 0 && `, ${soldOut} sold out`}</span>}
        actions={
          <>
            <Button variant="ghost" onClick={() => setShowImport(true)}><FileUp className="h-[18px] w-[18px]" /> Import from a sheet</Button>
            <Button variant="secondary" onClick={() => setShowCategoryDialog(true)}>Categories</Button>
            <Button onClick={startAdding}><Plus className="h-[18px] w-[18px]" /> Add dish</Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
            <Input aria-label="Search dishes" placeholder="Search dishes" className="rounded-full pl-12" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {categories.length > 1 && (
            <FilterChips
              label="Show a category"
              className="min-w-0 max-sm:-mx-4 max-sm:px-4"
              value={categoryFilter}
              onChange={setCategoryFilter}
              chips={[{ value: "all", label: "All", count: menuItems.length }, ...categories.map((c) => ({ value: c.id, label: c.name, count: menuItems.filter((m) => m.categoryId === c.id).length }))]}
            />
          )}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            tone={menuLoadFailed && menuItems.length === 0 ? "care" : "quiet"}
            icon={menuLoadFailed && menuItems.length === 0 ? undefined : UtensilsCrossed}
            title={emptyMenu.title}
            action={menuItems.length > 0 ? <Button variant="secondary" onClick={() => { setSearch(""); setCategoryFilter("all") }}>Show all dishes</Button> : !menuLoading && !menuLoadFailed && <Button onClick={startAdding}><Plus className="h-[18px] w-[18px]" /> Add your first dish</Button>}
          >
            {emptyMenu.text}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-3xl bg-surface-low px-4 sm:px-5">
            {filtered.map((item) => {
              const choices = (item.modifiers ?? []).map((m) => m.name).filter(Boolean)
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 lg:flex-nowrap">
                  <DishPlate name={item.name} className={cn("h-14 w-14", !item.isAvailable && "opacity-45 grayscale")} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[17px] font-semibold leading-[22px]">
                      <VegMark veg={item.isVeg} /><span className="min-w-0 break-words">{item.name}</span>
                      {item.isPopular && <Star aria-label="Popular" className="h-4 w-4 shrink-0 fill-haldi text-haldi" />}
                    </p>
                    {item.description && <p className="line-clamp-2 text-[15px] leading-5 text-ink-2 lg:line-clamp-1">{item.description}</p>}
                    {choices.length > 0 && <p className="line-clamp-1 text-sm leading-5 text-ink-2">Choices: {choices.join(", ")}</p>}
                  </div>
                  <p className="hidden w-36 shrink-0 text-[15px] leading-5 text-ink-2 lg:block">{categoryNameMap[item.categoryId] || "No category"}</p>
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                    {editingPrice?.id === item.id ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        aria-label={`Price of ${item.name}`}
                        className="h-11 w-24 rounded-[14px] px-3 text-right text-base tabular-nums"
                        value={editingPrice.value}
                        onChange={(e) => setEditingPrice({ id: item.id, value: e.target.value })}
                        onBlur={() => handleSavePrice(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSavePrice(item.id)
                          if (e.key === "Escape") setEditingPrice(null)
                        }}
                        autoFocus
                      />
                    ) : (
                      <button type="button" title="Change the price" aria-label={`${inr(item.price)}, change the price of ${item.name}`} onClick={() => setEditingPrice({ id: item.id, value: String(item.price) })} className="-ml-3 min-h-11 min-w-20 rounded-full px-3 text-left sm:text-right text-[17px] font-semibold tabular-nums underline decoration-line underline-offset-4 hover:bg-surface-mid sm:ml-0">{inr(item.price)}</button>
                    )}
                    <div className="flex items-center gap-2">
                      <span className={cn("flex items-center justify-end gap-1.5 text-sm font-semibold sm:w-[104px]", item.isAvailable ? "text-ink-2 max-[359px]:hidden" : "text-ink")}>{!item.isAvailable && <ToneShape tone="quiet" />}{item.isAvailable ? "On the menu" : "Sold out"}</span>
                      <Switch aria-label={`${item.name}: ${item.isAvailable ? "available, tap to hide" : "hidden, tap to make available"}`} checked={item.isAvailable} onCheckedChange={() => toggleMenuAvailability(item.id)} />
                      <Button variant="ghost" size="icon" title="Change this dish" aria-label={`Edit ${item.name}`} onClick={() => setEditingDish({ ...item, modifiers: item.modifiers || [] })}><Pencil className="h-5 w-5" /></Button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Categories */}
      <Dialog open={showCategoryDialog} onOpenChange={setShowCategoryDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Categories</DialogTitle>
            <DialogDescription>Guests see them as tabs on the menu, in this order.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            {categories.length > 0 && (
              <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                {categories.map((c) => {
                  const count = menuItems.filter((m) => m.categoryId === c.id).length
                  return (
                    <li key={c.id} className="flex min-h-14 flex-wrap items-center gap-x-1 gap-y-1 py-1.5">
                      {renaming?.id === c.id ? (
                        <>
                          <Input value={renaming.name} onChange={(e) => setRenaming({ id: c.id, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && void handleRenameCategory()} autoFocus className="min-w-0 flex-1" aria-label={`Rename ${c.name}`} />
                          <Button variant="secondary" disabled={busyAction || !renaming.name.trim()} onClick={() => void handleRenameCategory()}>Save</Button>
                          <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
                        </>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 break-words text-base font-semibold">{c.name} <span className="block text-sm font-normal text-ink-2">{count} {count === 1 ? "dish" : "dishes"}</span></span>
                          <Button variant="ghost" className="px-3" onClick={() => setRenaming({ id: c.id, name: c.name })}>Rename</Button>
                          <Button variant="ghost" className="px-3 text-kokum" disabled={busyAction || count > 0} title={count > 0 ? "Move or delete its dishes first" : undefined} onClick={() => void handleDeleteCategory(c.id, c.name)}>Delete</Button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <div>
              <label htmlFor="new-category" className="mb-1.5 block text-[15px] font-semibold">New category</label>
              <Input id="new-category" placeholder="Cold drinks, desserts" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowCategoryDialog(false)}>Close</Button>
            <Button disabled={!newCategoryName.trim() || isSubmittingCategory} onClick={handleCreateCategory}>{isSubmittingCategory ? "Adding…" : "Add category"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add New Dish Dialog */}
      {outletId && (
        <MenuImportDialog
          open={showImport}
          onClose={() => setShowImport(false)}
          restaurantId={outletId}
          onImported={() => { if (outletSlug) void useAdminStore.getState().fetchDashboardData(outletSlug) }}
        />
      )}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Add a dish</DialogTitle></DialogHeader>
          <DishFields dish={newDish} onChange={setNewDish} categories={categoryOpts} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowAddDialog(false)}>Cancel</Button>
            <Button onClick={handleCreateDish} disabled={busyAction || !newDish.name.trim() || !newDish.price}>Add dish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dish Dialog */}
      {editingDish && (
        <Dialog open onOpenChange={(open) => { if (!open) { setEditingDish(null); setConfirmDeleteDish(false) } }}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader><DialogTitle>Change a dish</DialogTitle></DialogHeader>
            <DishFields dish={editingDish} onChange={setEditingDish} categories={categoryOpts} parsePrice />
            <DialogFooter className="flex-wrap items-center">
              {confirmDeleteDish ? (
                <div className="mr-auto flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                  Delete this dish?
                  <Button variant="destructive" disabled={busyAction} onClick={() => void handleDeleteDish()}>Yes, delete</Button>
                  <Button variant="ghost" onClick={() => setConfirmDeleteDish(false)}>Keep it</Button>
                </div>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmDeleteDish(true)} className="mr-auto px-3 text-kokum">Delete dish</Button>
              )}
              <Button variant="ghost" onClick={() => { setEditingDish(null); setConfirmDeleteDish(false) }}>Cancel</Button>
              <Button onClick={handleSaveEditedDish} disabled={busyAction}>Save changes</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

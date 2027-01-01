import { inr } from "@/lib/money"
import { useState, useEffect } from "react"
import { useAuthStore } from "@/stores/useAuthStore"
import { useAdminStore } from "@/stores/useAdminStore"
import { api, errMsg } from "@/lib/api"
import { UpgradeNotice, isPlanError } from "@/components/UpgradeNotice"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Stat } from "@/components/ui/stat"
import { Banner, StatusBadge } from "@/components/ui/status"
import { EmptyState } from "@/components/ui/empty"
import { FilterChips, ViewTabs } from "@/components/ui/chips"
import { DishPlate } from "@/components/food/DishPlate"
import { Boxes, ChefHat, PackagePlus, PackageX, Pencil, Plus, RefreshCw, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { amount } from "@/lib/units"
import { AddIngredientModal } from "../components/AddIngredientModal"
import { AdjustStockModal } from "../components/AdjustStockModal"
import { ReceiveStockModal } from "../components/ReceiveStockModal"
import { RecipeModal } from "../components/RecipeModal"
import { EditIngredientModal } from "../components/EditIngredientModal"
import { StockMovementsLedger } from "../components/StockMovementsLedger"
import type { Ingredient, MenuItem, Recipe, InventoryAlerts } from "@/types/domain"

type InventoryTab = "INGREDIENTS" | "RECIPES" | "LEDGER"

const LEVEL = {
  OK: { tone: "good", label: "Enough" },
  LOW: { tone: "care", label: "Low" },
  OUT: { tone: "stop", label: "Out of stock" },
} as const

/** A row that is a table row on a computer and a small block on a phone. The roles keep it a table for screen readers either way. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-4 md:table-row md:p-0"
const TD = "md:px-4 md:py-3 md:align-middle md:first:pl-6 md:last:pr-6"
const TH = "px-4 pb-2 pt-4 text-sm font-semibold text-ink-2 first:pl-6 last:pr-6"

export function AdminInventoryPage() {
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const menuItems = useAdminStore((s) => s.menuItems)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)

  const [activeTab, setActiveTab] = useState<InventoryTab>("INGREDIENTS")
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [alerts, setAlerts] = useState<InventoryAlerts | null>(null)
  const [loading, setLoading] = useState(!!currentOutlet?.id) // the first read is in flight from the start
  const [recipesFailed, setRecipesFailed] = useState(false)
  const [search, setSearch] = useState("")
  const [stockFilter, setStockFilter] = useState<"ALL" | "HEALTHY" | "LOW" | "OUT" | "ARCHIVED">("ALL")

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false)
  const [showReceiveModal, setShowReceiveModal] = useState(false)
  const [adjustingIngredient, setAdjustingIngredient] = useState<Ingredient | null>(null)
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(null)
  const [recipeMenuItem, setRecipeMenuItem] = useState<MenuItem | null>(null)

  const restaurantId = currentOutlet?.id || ""

  const [loadError, setLoadError] = useState<{ message: string; plan: boolean } | null>(null)

  type InventorySnapshot = { ings: Ingredient[]; recs: Recipe[] | null; alts: InventoryAlerts | null }
  const readInventory = async (): Promise<InventorySnapshot> => {
    const [ings, recs, alts] = await Promise.all([
      api.inventory.listIngredients(restaurantId),
      api.inventory.listRecipes(restaurantId).catch(() => null),
      api.inventory.getAlerts(restaurantId).catch(() => null),
    ])
    return { ings: ings || [], recs, alts }
  }
  const applyInventory = (r: InventorySnapshot) => {
    setIngredients(r.ings)
    if (r.recs) setRecipes(r.recs)
    setRecipesFailed(!r.recs)
    setAlerts(r.alts)
    setLoadError(null)
    if (currentOutlet?.slug) fetchDashboardData(currentOutlet.slug)
  }
  const failInventory = (err: unknown) => setLoadError({ message: errMsg(err, "Could not load inventory"), plan: isPlanError(err) })

  // Refresh / retry buttons
  const loadData = () => {
    if (!restaurantId) return
    setLoading(true)
    setLoadError(null)
    readInventory().then(applyInventory, failInventory).finally(() => setLoading(false))
  }

  // First load, and whenever the outlet changes. State is only set once the response has arrived.
  useEffect(() => {
    if (!restaurantId) return
    let alive = true
    readInventory().then(
      (r) => { if (alive) applyInventory(r) },
      (e) => { if (alive) failInventory(e) },
    ).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId])

  if (loadError?.plan) {
    return <UpgradeNotice message={loadError.message} />
  }

  // KPIs
  // Counts come from the live list (T-060): they update at once after a create, adjust, receive or edit, with no Refresh
  const activeIngredients = ingredients.filter((i) => i.isActive !== false)
  const archivedCount = ingredients.length - activeIngredients.length
  const totalItems = activeIngredients.length
  const outOfStockCount = activeIngredients.filter((i) => Number(i.currentStock) <= 0).length
  const lowStockCount = activeIngredients.filter(
    (i) => Number(i.currentStock) > 0 && Number(i.currentStock) <= Number(i.minimumStock) && Number(i.minimumStock) > 0
  ).length
  void alerts
  const totalValuation = activeIngredients.reduce(
    (sum, i) => sum + Math.max(0, Number(i.currentStock)) * Number(i.costPerUnit || 0),
    0
  )

  const level = (i: Ingredient) => {
    const stock = Number(i.currentStock), min = Number(i.minimumStock)
    return stock <= 0 ? "OUT" : min > 0 && stock <= min ? "LOW" : "OK"
  }
  // What runs out first comes first; the order inside each group stays as it was
  const urgency = { OUT: 0, LOW: 1, OK: 2 }

  const filteredIngredients = ingredients.filter((i) => {
    if ((stockFilter === "ARCHIVED") !== (i.isActive === false)) return false
    const stock = Number(i.currentStock)
    const min = Number(i.minimumStock)

    if (stockFilter === "OUT" && stock > 0) return false
    if (stockFilter === "LOW" && (stock <= 0 || stock > min || min <= 0)) return false
    if (stockFilter === "HEALTHY" && (stock <= min && min > 0)) return false

    if (!search.trim()) return true
    const q = search.toLowerCase()
    return i.name.toLowerCase().includes(q) || (i.sku && i.sku.toLowerCase().includes(q))
  }).sort((a, b) => urgency[level(a)] - urgency[level(b)])
  const recipeOf = (id: string) => recipes.find((r) => r.menuItemId === id)
  const without = menuItems.filter((m) => !recipeOf(m.id)).length

  return (
    <PageShell>
      <PageHeader
        title="Stock"
        sub="What is running out comes first."
        actions={
          <>
            <Button variant="ghost" size="icon" onClick={loadData} disabled={loading} aria-label="Refresh" title="Refresh" className="bg-transparent"><RefreshCw className={cn("h-5 w-5", loading && "animate-spin")} /></Button>
            <Button variant="secondary" onClick={() => setShowAddModal(true)} disabled={!restaurantId}><Plus className="h-5 w-5" /> Add ingredient</Button>
            <Button onClick={() => setShowReceiveModal(true)} disabled={!restaurantId || activeIngredients.length === 0}><PackagePlus className="h-5 w-5" /> Receive delivery</Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-4 pb-16 sm:px-6">
        {loadError && (
          <Banner tone="stop" title="Your stock could not be loaded" actions={<Button variant="secondary" onClick={loadData}>Try again</Button>}>{loadError.message}</Banner>
        )}

        <ViewTabs
          label="Part of stock"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[{ value: "INGREDIENTS", label: "Ingredients" }, { value: "RECIPES", label: "Recipes" }, { value: "LEDGER", label: "History" }]}
        />

        {activeTab === "INGREDIENTS" && (
          <>
            {activeIngredients.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <Stat title="Out of stock" value={outOfStockCount} sub={outOfStockCount ? "Buy these first" : "Nothing has run out"} tone={outOfStockCount ? "stop" : undefined} />
                <Stat title="Low" value={lowStockCount} sub="At or below your reorder amount" tone={lowStockCount ? "care" : undefined} />
                <Stat title="Ingredients" value={totalItems} sub="In use" />
                <Stat title="Worth in stock" value={inr(Math.round(totalValuation))} sub="At what you paid" />
              </div>
            )}

            {ingredients.length > 0 && (
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative w-full lg:max-w-xs">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
                  <Input type="search" aria-label="Search ingredients" placeholder="Search name or code" className="pl-12" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <FilterChips
                  label="Show"
                  value={stockFilter}
                  onChange={setStockFilter}
                  chips={[
                    { value: "ALL", label: "All", count: totalItems },
                    { value: "OUT", label: "Out of stock", count: outOfStockCount },
                    { value: "LOW", label: "Low", count: lowStockCount },
                    { value: "HEALTHY", label: "Enough" },
                    ...(archivedCount > 0 ? [{ value: "ARCHIVED" as const, label: "Put away", count: archivedCount }] : []),
                  ]}
                />
              </div>
            )}

            <section className="overflow-hidden rounded-3xl bg-surface-low">
              {filteredIngredients.length === 0 ? (
                loading ? (
                  <p role="status" className="px-6 py-16 text-center text-ink-2">Loading ingredients…</p>
                ) : loadError ? (
                  <p className="px-6 py-16 text-center text-ink-2">Ingredients could not be loaded</p>
                ) : ingredients.length === 0 ? (
                  <EmptyState icon={Boxes} title="Start with your five biggest costs" action={<Button onClick={() => setShowAddModal(true)}><Plus className="h-5 w-5" /> Add ingredient</Button>}>Milk, butter, paneer… Pangat will warn you before they run out.</EmptyState>
                ) : (
                  <EmptyState icon={Search} title="No ingredients found" action={<Button variant="secondary" onClick={() => { setSearch(""); setStockFilter("ALL") }}>Show all</Button>}>Try another word, or look at all of them.</EmptyState>
                )
              ) : (
                <table role="table" className="block w-full text-left md:table">
                  <thead role="rowgroup" className="hidden md:table-header-group">
                    <tr role="row">
                      <th scope="col" className={TH}>Ingredient</th>
                      <th scope="col" className={TH}>Status</th>
                      <th scope="col" className={cn(TH, "text-right")}>In stock</th>
                      <th scope="col" className={cn(TH, "text-right")}>Reorder at</th>
                      <th scope="col" className={cn(TH, "text-right")}>Cost each</th>
                      <th scope="col" className={cn(TH, "text-right")}>Worth</th>
                      <th scope="col" className={TH}><span className="sr-only">Change</span></th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup" className="block divide-y divide-line md:table-row-group md:border-t md:border-line">
                    {filteredIngredients.map((ing) => {
                      const min = Number(ing.minimumStock)
                      const cost = Number(ing.costPerUnit || 0)
                      const l = LEVEL[level(ing)]
                      return (
                        <tr role="row" key={ing.id} className={ROW}>
                          <td role="cell" aria-label={ing.name} className={cn(TD, "min-w-0")}>
                            <p className="break-words text-base font-semibold leading-6">{ing.name}</p>
                            {ing.sku && <p className="text-sm leading-5 text-ink-2">{ing.sku}</p>}
                          </td>
                          <td role="cell" className={cn(TD, "justify-self-end")}><StatusBadge tone={l.tone} icon={l.tone === "stop" ? PackageX : undefined}>{l.label}</StatusBadge></td>
                          <td role="cell" className={cn(TD, "text-base font-semibold md:text-right")}>{amount(ing.currentStock, ing.unit)}</td>
                          <td role="cell" className={cn(TD, "justify-self-end text-[15px] text-ink-2 md:text-right")}>{min > 0 ? <><span className="md:hidden">Reorder at </span>{amount(min, ing.unit)}</> : <span className="hidden md:inline">Not set</span>}</td>
                          <td role="cell" className={cn(TD, "hidden text-[15px] tabular-nums md:table-cell md:text-right")}>{inr(cost)}</td>
                          <td role="cell" className={cn(TD, "text-[15px] tabular-nums text-ink-2 md:text-right md:text-ink")}><span className="md:hidden">Worth </span>{inr(Math.max(0, Number(ing.currentStock)) * cost)}</td>
                          <td role="cell" className={cn(TD, "justify-self-end whitespace-nowrap md:text-right")}>
                            <Button variant="ghost" className="px-4" onClick={() => setAdjustingIngredient(ing)} aria-label={`Correct ${ing.name}`}>Correct</Button>
                            <Button variant="ghost" size="icon" onClick={() => setEditingIngredient(ing)} aria-label={`Edit ${ing.name}`}><Pencil className="h-5 w-5" /></Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        {activeTab === "RECIPES" && (
          <>
            {recipesFailed ? (
              <Banner tone="stop" title="Recipes could not be loaded" actions={<Button variant="secondary" onClick={loadData}>Try again</Button>}>Your recipes are safe. Nothing was changed.</Banner>
            ) : (
              <Banner tone={without ? "hand" : "good"} icon={ChefHat} title={without === 0 ? "Every dish has a recipe" : without === 1 ? "1 dish has no recipe" : `${without} dishes have no recipe`}>
                With a recipe, stock goes down by itself each time the dish is ordered.
              </Banner>
            )}
            <section className="overflow-hidden rounded-3xl bg-surface-low">
              {menuItems.length === 0 ? (
                <EmptyState icon={ChefHat} title="No dishes yet">Add dishes on the Menu page, then give each one a recipe here.</EmptyState>
              ) : (
                <table role="table" aria-label="Recipes" className="block w-full text-left md:table">
                  <tbody role="rowgroup" className="block divide-y divide-line md:table-row-group">
                    {menuItems.map((item) => {
                      const recipe = recipeOf(item.id)
                      return (
                        <tr role="row" key={item.id} className={ROW}>
                          <td role="cell" aria-label={item.name} className={cn(TD, "col-span-2")}>
                            <div className="flex items-center gap-3">
                              <DishPlate name={item.name} className="h-11 w-11" />
                              <div className="min-w-0"><p className="break-words text-base font-semibold leading-6">{item.name}</p><p className="text-sm tabular-nums leading-5 text-ink-2">{inr(item.price)}</p></div>
                            </div>
                          </td>
                          <td role="cell" className={cn(TD, "col-span-2 text-[15px] leading-6 text-ink-2 md:w-1/2")}>
                            {recipe?.ingredients?.length
                              ? recipe.ingredients.map((ri) => `${ri.ingredient?.name || "Ingredient"} ${amount(ri.quantity, ri.unit)}`).join(", ")
                              : recipesFailed ? "Recipe could not be loaded" : "No ingredients yet"}
                          </td>
                          <td role="cell" className={TD}>
                            {recipe ? <StatusBadge tone="good">Recipe on</StatusBadge> : !recipesFailed && <StatusBadge tone="quiet">No recipe</StatusBadge>}
                          </td>
                          <td role="cell" className={cn(TD, "justify-self-end whitespace-nowrap md:text-right")}>
                            <Button variant="ghost" className="px-4" onClick={() => setRecipeMenuItem(item)} aria-label={`${recipe ? "Edit" : "Add"} recipe for ${item.name}`}>{recipe ? "Edit recipe" : "Add recipe"}</Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        {activeTab === "LEDGER" && <StockMovementsLedger restaurantId={restaurantId} />}
      </div>

      <AddIngredientModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        restaurantId={restaurantId}
        onIngredientAdded={(newIng) => {
          setIngredients([newIng, ...ingredients])
        }}
      />

      <AdjustStockModal
        open={!!adjustingIngredient}
        onOpenChange={(open) => !open && setAdjustingIngredient(null)}
        restaurantId={restaurantId}
        ingredient={adjustingIngredient}
        onStockAdjusted={(updated) => {
          setIngredients(ingredients.map((i) => (i.id === updated.id ? updated : i)))
        }}
      />

      <EditIngredientModal
        ingredient={editingIngredient}
        onOpenChange={(open) => !open && setEditingIngredient(null)}
        restaurantId={restaurantId}
        onIngredientUpdated={(updated) => {
          setIngredients((prev) => prev.map((i) => (i.id === updated.id ? updated : i)))
        }}
      />

      <ReceiveStockModal
        open={showReceiveModal}
        onOpenChange={setShowReceiveModal}
        restaurantId={restaurantId}
        ingredients={activeIngredients}
        onStockReceived={(updatedList) => {
          const map = new Map(updatedList.map((u) => [u.id, u]))
          setIngredients(ingredients.map((i) => map.get(i.id) || i))
        }}
      />

      <RecipeModal
        open={!!recipeMenuItem}
        onOpenChange={(open) => !open && setRecipeMenuItem(null)}
        restaurantId={restaurantId}
        menuItem={recipeMenuItem}
        ingredients={activeIngredients}
        onRecipeRemoved={(menuItemId) => setRecipes((prev) => prev.filter((r) => r.menuItemId !== menuItemId))}
        onRecipeSaved={(saved) => {
          setRecipes((prev) => {
            const filtered = prev.filter((r) => r.menuItemId !== saved.menuItemId)
            return [...filtered, saved]
          })
        }}
      />
    </PageShell>
  )
}

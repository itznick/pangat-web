import * as React from "react"
import { FileUp, Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { Banner } from "@/components/ui/status"
import { cn } from "@/lib/utils"
import { api, ApiError, errMsg, type MenuImportResult } from "@/lib/api"
import { toast } from "@/components/ui/toast"

const SAMPLE = "category,name,price,description,veg\nBeverages,Masala Chai,20,Strong tea with ginger,veg\nSnacks,Chicken Roll,90,\"Spicy, with onions\",non-veg\n"
const MAX_BYTES = 200_000

/**
 * Bulk menu entry: choose a CSV, CHECK it (nothing is saved), read what will happen, then import. Every problem is listed with its line
 * number; one bad row blocks the import so a half-finished menu is never created.
 */
export function MenuImportDialog({ open, onClose, restaurantId, onImported }: { open: boolean; onClose: () => void; restaurantId: string; onImported: () => void }) {
  const [csv, setCsv] = React.useState("")
  const [fileName, setFileName] = React.useState("")
  const [updatePrices, setUpdatePrices] = React.useState(false)
  const [busy, setBusy] = React.useState<"check" | "import" | null>(null)
  const [result, setResult] = React.useState<MenuImportResult | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const reset = () => { setCsv(""); setFileName(""); setResult(null); setError(null); setUpdatePrices(false); setBusy(null) }
  const close = () => { reset(); onClose() }

  const onFile = async (f: File | undefined) => {
    setResult(null); setError(null)
    if (!f) return
    if (f.size > MAX_BYTES) { setError(`That file is too large (limit ${MAX_BYTES / 1000} KB). Split it into smaller files.`); return }
    setFileName(f.name)
    setCsv(await f.text())
  }
  const check = async (nextUpdate = updatePrices) => {
    setBusy("check"); setError(null)
    try {
      setResult(await api.menu.importCsv({ restaurantId, csv, dryRun: true, updatePrices: nextUpdate }))
    } catch (e) {
      setResult(null)
      setError(errMsg(e))
    } finally { setBusy(null) }
  }
  const doImport = async () => {
    setBusy("import"); setError(null)
    try {
      const r = await api.menu.importCsv({ restaurantId, csv, dryRun: false, updatePrices })
      toast.success(`Imported ${r.summary.create} dish${r.summary.create === 1 ? "" : "es"}${r.summary.update ? `, updated ${r.summary.update} price${r.summary.update === 1 ? "" : "s"}` : ""}.`)
      onImported()
      close()
    } catch (e) {
      // a row error after the check (the file changed? another import ran?) comes back with the details: show them, import nothing
      const d = e instanceof ApiError ? (e.details as unknown as MenuImportResult | undefined) : undefined
      if (d?.errors) setResult(d)
      setError(errMsg(e))
    } finally { setBusy(null) }
  }
  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: "text/csv" }))
    const a = document.createElement("a"); a.href = url; a.download = "pangat-menu-sample.csv"; a.click()
    URL.revokeObjectURL(url)
  }

  const blocked = !result || result.summary.errors > 0 || result.summary.create + result.summary.update === 0
  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import a menu</DialogTitle>
          <DialogDescription>Save your sheet as CSV, with the columns category, name, price, description and veg. Only name and price are needed.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className={cn(buttonVariants({ variant: "secondary" }), "cursor-pointer focus-within:ring-[3px] focus-within:ring-leaf")}>
              <FileUp className="h-5 w-5" /> {fileName ? "Choose another file" : "Choose a file"}
              <input type="file" accept=".csv,text/csv" className="sr-only" aria-label="Choose CSV file" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>
            <Button type="button" variant="ghost" onClick={downloadSample}>Download a sample</Button>
          </div>
          {fileName && <p className="break-words text-base font-semibold">{fileName}</p>}
          {error && <Banner tone="stop" title="That did not work">{error}</Banner>}

          {result && (
            <div data-testid="import-preview" className="space-y-3">
              <Banner tone={result.summary.errors ? "care" : "good"}>
                {result.summary.create} new dish{result.summary.create === 1 ? "" : "es"}
                {result.summary.newCategories ? ` in ${result.summary.newCategories} new categor${result.summary.newCategories === 1 ? "y" : "ies"}` : ""}
                {result.summary.update ? `, ${result.summary.update} price update${result.summary.update === 1 ? "" : "s"}` : ""}
                {result.summary.skip ? `, ${result.summary.skip} skipped` : ""}
                {result.summary.errors ? `, ${result.summary.errors} with problems` : ""}. Nothing is saved yet.
              </Banner>
              {result.errors.length > 0 && (
                <ul className="max-h-40 space-y-1.5 overflow-y-auto text-[15px] leading-5 text-kokum" aria-label="Problems">
                  {result.errors.map((e) => <li key={e.line}>Line {e.line}: {e.message}</li>)}
                </ul>
              )}
              {result.summary.skip > 0 && (
                <details className="text-[15px] leading-5 text-ink-2">
                  <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-leaf">Why were {result.summary.skip} skipped?</summary>
                  <ul className="max-h-32 space-y-1.5 overflow-y-auto">
                    {result.rows.filter((r) => r.action === "skip").map((r) => <li key={r.line}>Line {r.line}, {r.name}: {r.reason}</li>)}
                  </ul>
                </details>
              )}
              <label className="flex cursor-pointer items-start gap-3 text-base leading-6">
                <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--leaf)]" checked={updatePrices} onChange={(e) => { setUpdatePrices(e.target.checked); void check(e.target.checked) }} />
                <span>Change the price of dishes already on the menu<span className="block text-sm text-ink-2">Same category and name. Nothing is deleted or renamed.</span></span>
              </label>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={close}>Not now</Button>
          {csv && !result ? (
            <Button type="button" onClick={() => void check()} disabled={busy !== null}>{busy === "check" && <Loader2 className="h-5 w-5 animate-spin" />} Check the file</Button>
          ) : (
            <Button type="button" onClick={() => void doImport()} disabled={blocked || busy !== null}>
              {busy === "import" && <Loader2 className="h-5 w-5 animate-spin" />} {result && result.summary.errors > 0 ? "Fix the file to import" : "Import"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

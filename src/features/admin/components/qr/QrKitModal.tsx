import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { useModal } from "@/hooks/useModal"
import { createPortal } from "react-dom"
import { Check, ChevronLeft, ChevronRight, Copy, Download, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChoiceMark, choiceRow } from "@/components/ui/choice"
import { FilterChips } from "@/components/ui/chips"
import { CloseButton } from "@/components/ui/close-button"
import { selectClass } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { guestMenuPath } from "@/lib/tableLink"
import { LAYOUTS, QrStandee, qrDataUrl, useQrDataUrl, type StandeeLayout, type StandeeTheme } from "./QrStandee"

export interface KitTable {
  label: string
  /** The secret part of the table's QR code: a card printed without it cannot take table orders */
  token?: string | null
  /** e.g. "Indoor" / "Outdoor" */
  section?: string
}

interface QrKitModalProps {
  open: boolean
  onClose: () => void
  outletName: string
  outletSlug: string
  upiVpa?: string
  tables: KitTable[]
  /** Index of the table shown first */
  initial?: number
}

const PREFS_KEY = "pangat_qr_prefs"
const tableUrl = (slug: string, t: KitTable) => `${typeof window !== "undefined" ? window.location.origin : ""}${guestMenuPath(slug, t.label, t.token)}`
const tableText = (label: string) => {
  const t = label.trim()
  if (/^table/i.test(t)) return t
  const plain = t.match(/^T0*(\d+)$/i)
  if (plain) return `Table ${plain[1].padStart(2, "0")}`
  const outdoor = t.match(/^OD0*(\d+)$/i)
  if (outdoor) return `Outdoor ${outdoor[1].padStart(2, "0")}`
  return `Table ${t}`
}

function loadPrefs(): { layout: StandeeLayout; theme: StandeeTheme; showUrl: boolean; showUpi: boolean } {
  try {
    return { layout: "tent", theme: "light", showUrl: false, showUpi: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }
  } catch {
    return { layout: "tent", theme: "light", showUrl: false, showUpi: false }
  }
}

/** One place for QR standees: preview, tweak, download and print a single table or the whole floor. */
export function QrKitModal({ open, onClose, outletName, outletSlug, upiVpa, tables, initial = 0 }: QrKitModalProps) {
  const [idx, setIdx] = React.useState(initial)
  const [prefs, setPrefs] = React.useState(loadPrefs)
  const [copied, setCopied] = React.useState(false)
  const [printJob, setPrintJob] = React.useState<{ items: { table: KitTable; qr: string; url: string }[] } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const modalRef = useModal(open && !printJob, onClose)

  useOnChange(`${open}|${initial}|${tables.length}`, () => {
    if (open) setIdx(Math.min(Math.max(initial, 0), Math.max(tables.length - 1, 0)))
  })

  const update = (patch: Partial<typeof prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch }
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })

  const table = tables[idx]
  const url = table ? tableUrl(outletSlug, table) : ""
  const qr = useQrDataUrl(url)
  const many = tables.length > 1
  const spec = LAYOUTS[prefs.layout]

  // Print: render every card into a body-level root, then hand off to the browser
  React.useEffect(() => {
    if (!printJob) return
    const done = () => setPrintJob(null)
    window.addEventListener("afterprint", done, { once: true })
    const t = window.setTimeout(() => window.print(), 250)
    return () => {
      clearTimeout(t)
      window.removeEventListener("afterprint", done)
    }
  }, [printJob])

  const startPrint = async (all: boolean) => {
    setBusy(true)
    try {
      const list = all ? tables : [table]
      const items = await Promise.all(list.map(async (t) => ({ table: t, url: tableUrl(outletSlug, t), qr: await qrDataUrl(tableUrl(outletSlug, t), 800) })))
      setPrintJob({ items })
    } finally {
      setBusy(false)
    }
  }

  const downloadQr = async () => {
    const data = await qrDataUrl(url, 1024)
    const a = document.createElement("a")
    a.href = data
    a.download = `${outletSlug}-${table.label}-qr.png`
    a.click()
  }

  const copy = () => {
    navigator.clipboard?.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  if (!open || !table) return null

  const cols = prefs.layout === "tent" ? 2 : 3

  return createPortal(
    <>
      <div ref={modalRef} role="dialog" aria-modal="true" aria-label="Table QR cards" className="fixed inset-0 z-[60] flex items-end justify-center p-2 text-ink sm:items-center sm:p-6">
        <div className="fixed inset-0 bg-black/50 animate-in fade-in duration-200" onClick={onClose} />
        <div className="relative grid grid-cols-1 max-h-[calc(100dvh-1rem)] w-full max-w-[880px] overflow-y-auto rounded-[28px] bg-surface-low shadow-[var(--float)] animate-in fade-in zoom-in-95 duration-200 md:grid-cols-2">
          <div className="flex min-w-0 flex-col items-center justify-center gap-5 bg-surface-mid p-6">
            <div className="w-full" style={{ maxWidth: prefs.layout === "tent" ? 250 : 220 }}>
              <QrStandee layout={prefs.layout} theme={prefs.theme} outletName={outletName} tableLabel={tableText(table.label)} section={table.section} qr={qr} url={url} upiVpa={upiVpa} showUrl={prefs.showUrl} showUpi={prefs.showUpi} />
            </div>
            {many && (
              <div className="flex w-full max-w-[300px] items-center gap-2">
                <Button type="button" variant="secondary" size="icon" onClick={() => setIdx((i) => (i - 1 + tables.length) % tables.length)} aria-label="Previous table"><ChevronLeft className="h-5 w-5" /></Button>
                <select value={idx} onChange={(e) => setIdx(Number(e.target.value))} aria-label="Choose table" className={cn(selectClass, "min-w-0 flex-1")}>
                  {tables.map((t, i) => <option key={t.label + i} value={i}>{tableText(t.label)}{t.section ? `, ${t.section}` : ""}</option>)}
                </select>
                <Button type="button" variant="secondary" size="icon" onClick={() => setIdx((i) => (i + 1) % tables.length)} aria-label="Next table"><ChevronRight className="h-5 w-5" /></Button>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-5 p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-heading text-2xl font-semibold leading-[30px]">{many ? "QR cards for your tables" : `QR card for ${tableText(table.label)}`}</h2>
              <CloseButton onClick={onClose} />
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-[15px] font-semibold">Size</legend>
              {(Object.keys(LAYOUTS) as StandeeLayout[]).map((k) => (
                <label key={k} className={choiceRow(prefs.layout === k)}>
                  <input type="radio" name="qr-size" className="sr-only" checked={prefs.layout === k} onChange={() => update({ layout: k })} />
                  <ChoiceMark on={prefs.layout === k} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{LAYOUTS[k].label}</span><span className="block text-sm">{LAYOUTS[k].hint}</span></span>
                </label>
              ))}
            </fieldset>

            <FilterChips label="Colour" value={prefs.theme} onChange={(theme) => update({ theme })} chips={[{ value: "light", label: "Light, uses less ink" }, { value: "dark", label: "Dark" }]} />

            <div className="space-y-1">
              <Row id="qr-url" label="Print the link under the code" checked={prefs.showUrl} onChange={(v) => update({ showUrl: v })} />
              {upiVpa && <Row id="qr-upi" label="Print your UPI ID" checked={prefs.showUpi} onChange={(v) => update({ showUpi: v })} />}
            </div>

            <div className="flex flex-wrap gap-2">
              {many ? (
                <>
                  <Button type="button" onClick={() => void startPrint(true)} disabled={busy}><Printer className="h-5 w-5" /> Print all {tables.length}</Button>
                  <Button type="button" variant="secondary" onClick={() => void startPrint(false)} disabled={busy || !qr}>Print this one</Button>
                </>
              ) : (
                <Button type="button" onClick={() => void startPrint(false)} disabled={busy || !qr}><Printer className="h-5 w-5" /> Print</Button>
              )}
              <Button type="button" variant="ghost" onClick={() => void downloadQr()} disabled={!qr}><Download className="h-5 w-5" /> Save picture</Button>
              <Button type="button" variant="ghost" onClick={copy}>{copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />} {copied ? "Copied" : "Copy link"}</Button>
            </div>
            <p className="text-sm leading-5 text-ink-2">{spec.perSheet}. Print at 100% size, then cut.</p>
          </div>
        </div>
      </div>

      {/* Print root: invisible on screen, the only thing visible when printing */}
      {printJob &&
        createPortal(
          <div id="qr-print-root" style={{ ["--w" as string]: `${spec.w}mm`, ["--cols" as string]: cols }}>
            <style>{`
              #qr-print-root{display:none}
              @media print{
                @page{size:A4;margin:10mm}
                body > *:not(#qr-print-root){display:none!important}
                html,body{background:#fff!important}
                #qr-print-root{display:grid!important;grid-template-columns:repeat(var(--cols),var(--w));gap:6mm;justify-content:center;align-content:start;background:#fff}
                #qr-print-root .qr-card{width:var(--w);break-inside:avoid;box-shadow:none!important}
              }
            `}</style>
            {printJob.items.map(({ table: t, qr: q, url: u }) => (
              <QrStandee key={t.label} layout={prefs.layout} theme={prefs.theme} outletName={outletName} tableLabel={tableText(t.label)} section={t.section} qr={q} url={u} upiVpa={upiVpa} showUrl={prefs.showUrl} showUpi={prefs.showUpi} />
            ))}
          </div>,
          document.body
        )}
    </>,
    document.body
  )
}

function Row({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <label htmlFor={id} className="text-base">{label}</label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

import { create } from "zustand"
import { X } from "lucide-react"
import { ToneShape, type StatusTone } from "./status"
import { cn } from "@/lib/utils"

type Kind = "success" | "error" | "info"
interface ToastItem {
  id: number
  kind: Kind
  message: string
}

interface ToastStore {
  items: ToastItem[]
  push: (kind: Kind, message: string) => void
  dismiss: (id: number) => void
}

let nextId = 1
const useToastStore = create<ToastStore>((set, get) => ({
  items: [],
  push: (kind, message) => {
    const id = nextId++
    // identical message already on screen: don't stack duplicates
    if (get().items.some((t) => t.message === message && t.kind === kind)) return
    set((s) => ({ items: [...s.items.slice(-3), { id, kind, message }] }))
    window.setTimeout(() => get().dismiss(id), kind === "error" ? 7000 : 4000)
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}))

/** Non-blocking notifications (replaces window.alert). */
export const toast = {
  success: (m: string) => useToastStore.getState().push("success", m),
  error: (m: string) => useToastStore.getState().push("error", m),
  info: (m: string) => useToastStore.getState().push("info", m),
}

const TONE: Record<Kind, StatusTone> = { success: "good", error: "stop", info: "hand" }

/** Mount once near the app root. Announced politely to screen readers; sits above bottom bars on phones. */
export function Toaster() {
  const items = useToastStore((s) => s.items)
  const dismiss = useToastStore((s) => s.dismiss)
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom)+var(--bottom-bar,0px))] z-[200] flex flex-col items-center gap-2 px-3 sm:items-end sm:px-5"
    >
      {items.map((t) => {
        return (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex min-h-14 w-full max-w-[440px] items-center gap-3 rounded-2xl bg-night py-2 pl-4 pr-2 text-[15px] leading-[22px] text-on-night shadow-[var(--float)] animate-in slide-in-from-bottom-2 fade-in duration-200"
            )}
          >
            <ToneShape tone={TONE[t.kind]} className="h-7 w-7" />
            <p className="min-w-0 flex-1 ">{t.message}</p>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-night hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

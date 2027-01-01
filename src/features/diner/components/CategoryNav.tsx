import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export interface CategoryItem {
  id: string
  name: string
}

interface CategoryNavProps {
  categories: CategoryItem[]
  activeId: string
  onChange: (categoryId: string) => void
}

export function CategoryNav({ categories, activeId, onChange }: CategoryNavProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // Stick directly under the (variable-height) top bar instead of assuming a fixed offset
  const [top, setTop] = useState(88)
  useLayoutEffect(() => {
    const bar = document.getElementById("diner-topbar")
    if (!bar) return
    // On a phone held sideways the top bar scrolls away (it is not sticky there), so the category row sticks to the very top
    const measure = () => setTop(getComputedStyle(bar).position === "sticky" ? Math.round(bar.getBoundingClientRect().height) : 0)
    measure()
    window.addEventListener("resize", measure)
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", measure)
    const ro = new ResizeObserver(measure)
    ro.observe(bar)
    return () => { ro.disconnect(); window.removeEventListener("resize", measure) }
  }, [])

  // Keep the selected chip visible when the row overflows horizontally
  useEffect(() => {
    const box = scrollRef.current
    const active = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !active) return
    const a = active.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    if (a.left < b.left || a.right > b.right) box.scrollTo({ left: box.scrollLeft + (a.left - b.left) - (b.width - a.width) / 2, behavior: "smooth" })
  }, [activeId])

  const chip = (id: string, name: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={activeId === id}
      onClick={() => onChange(id)}
      className={cn(
        "min-h-11 shrink-0 whitespace-nowrap px-4 text-[15px] font-semibold transition-[border-radius,background-color] duration-200",
        activeId === id ? "rounded-full bg-mist text-on-mist" : "rounded-xl text-ink ring-1 ring-inset ring-line hover:bg-surface-mid",
      )}
    >
      {name}
    </button>
  )

  return (
    <div style={{ top }} className="sticky z-20 bg-surface">
      <div ref={scrollRef} className="flex items-center gap-2 overflow-x-auto px-4 py-2.5" style={{ scrollbarWidth: "none" }}>
        {chip("all", "All")}
        {categories.map((cat) => chip(cat.id, cat.name))}
      </div>
    </div>
  )
}

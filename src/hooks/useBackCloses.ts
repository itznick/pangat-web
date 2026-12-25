import { useEffect, useRef } from "react"

/** How many sheets using this hook are open now. They share one history entry, so moving from one sheet to the next adds none. */
let openSheets = 0
const onSheetEntry = () => Boolean((window.history.state as { sheet?: boolean } | null)?.sheet)

/**
 * The phone's Back button closes an open sheet instead of leaving the page. Opening adds a history entry for the same address, Back
 * removes it, and closing any other way takes it out again (unless the app has moved on to another page meanwhile).
 */
export function useBackCloses(open: boolean, onClose: () => void) {
  const cb = useRef(onClose)
  useEffect(() => {
    cb.current = onClose
  })
  useEffect(() => {
    if (!open) return
    openSheets++
    if (!onSheetEntry()) window.history.pushState({ ...window.history.state, sheet: true }, "")
    const onPop = () => {
      if (!onSheetEntry()) cb.current()
    }
    window.addEventListener("popstate", onPop)
    return () => {
      openSheets--
      window.removeEventListener("popstate", onPop)
      setTimeout(() => {
        if (openSheets === 0 && onSheetEntry()) window.history.back()
      }, 0)
    }
  }, [open])
}

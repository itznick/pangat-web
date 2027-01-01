import { useEscapeKey } from "@/hooks/useEscapeKey"
import { useFocusTrap, useScrollLock } from "@/hooks/useModal"
import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"

// Simple Dialog implementation
/** Links the title to its dialog, so a screen reader says the name when it opens */
const TitleId = React.createContext<string | undefined>(undefined)

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
  /** Two columns side by side */
  wide?: boolean
}

const Dialog = ({ open, onOpenChange, children, wide }: DialogProps) => {
  useEscapeKey(open, () => onOpenChange(false))
  const ref = React.useRef<HTMLDivElement>(null)
  useScrollLock(open)

  // The dialog is drawn on <body>, above every console surface: inside the console's content area it was trapped under the side
  // rail on tablets and desktops. The page's light-mode palette (.df / .lp) is carried over so colours stay the same.
  const anchor = React.useRef<HTMLSpanElement>(null)
  const [theme, setTheme] = React.useState<string | null>(null)
  const titleId = React.useId()
  React.useLayoutEffect(() => {
    if (!open) return
    const el = anchor.current
    setTheme(el?.closest(".df") ? "df" : el?.closest(".lp") ? "lp" : "")
  }, [open])
  // only once the dialog is on the page: the first render has nothing to put the focus in yet
  useFocusTrap(open && theme !== null, ref)

  if (!open) return null

  return (
    <>
      <span ref={anchor} hidden />
      {theme !== null && createPortal(
        <div className={theme || "plain-dialog"}>
          <TitleId.Provider value={titleId}><div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex items-end justify-center p-2 sm:items-center sm:p-4">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => onOpenChange(false)}
            />
            <div className={cn("relative z-50 w-full max-w-[calc(100vw-1rem)]", wide ? "sm:max-w-[860px]" : "sm:max-w-lg")}>
              {children}
            </div>
          </div></TitleId.Provider>
        </div>,
        document.body,
      )}
    </>
  )
}

const DialogContent = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "max-h-[88dvh] overflow-y-auto rounded-[28px] bg-surface-low p-6 text-ink shadow-[var(--float)] animate-in fade-in-0 slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:zoom-in-95",
      className
    )}
    {...props}
  >
    {children}
  </div>
)

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mb-4", className)} {...props} />
)

const DialogTitle = ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
  <h2 id={React.useContext(TitleId)} className={cn("font-heading text-2xl font-semibold leading-[30px] text-ink", className)} {...props} />
)

const DialogDescription = ({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
  <p className={cn("mt-1 text-base text-ink-2", className)} {...props} />
)

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mt-6 flex flex-wrap justify-end gap-2", className)} {...props} />
)

interface DialogTriggerProps {
  asChild?: boolean
  children: React.ReactNode
  onClick?: () => void
}

const DialogTrigger = ({ children, onClick }: DialogTriggerProps) => (
  <span onClick={onClick}>{children}</span>
)

export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger }

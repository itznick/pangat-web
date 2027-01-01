import { useEscapeKey } from "@/hooks/useEscapeKey"
import { useFocusTrap, useScrollLock } from "@/hooks/useModal"
import * as React from "react"
import { cn } from "@/lib/utils"

// Drawer / Sheet - bottom sheet implementation
interface DrawerProps {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  className?: string
}

const Drawer = ({ open, onClose, children, className }: DrawerProps) => {
  useEscapeKey(open, onClose)
  const ref = React.useRef<HTMLDivElement>(null)
  useScrollLock(open)
  useFocusTrap(open, ref)

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300",
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={onClose}
      />
      {/* Drawer panel */}
      <div
        ref={ref}
        role="dialog"
        aria-modal={open}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-[28px] bg-surface-low text-ink transition-transform duration-300 [transition-timing-function:cubic-bezier(.2,.9,.25,1)] max-w-xl mx-auto pb-[env(safe-area-inset-bottom,0px)]",
          open ? "translate-y-0" : "translate-y-full",
          className
        )}
      >
        <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-line mb-2 [@media(min-height:500px)]:mt-3 [@media(min-height:500px)]:mb-4" />
        {children}
      </div>
    </>
  )
}

const DrawerHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("px-5 pb-2", className)} {...props} />
)

const DrawerTitle = ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
  <h2 className={cn("font-heading text-[22px] font-semibold leading-7 text-ink", className)} {...props} />
)

const DrawerDescription = ({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
  <p className={cn("text-[15px] leading-5 text-ink-2", className)} {...props} />
)

const DrawerContent = ({ className, ...props }: React.ComponentProps<"div">) => (
  <div className={cn("px-5", className)} {...props} />
)

const DrawerFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("px-5 pt-3 pb-6", className)} {...props} />
)

export { Drawer, DrawerHeader, DrawerTitle, DrawerDescription, DrawerContent, DrawerFooter }

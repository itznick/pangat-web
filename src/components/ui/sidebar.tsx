import * as React from "react"
import { useOnChange } from "@/hooks/useOnChange"
import { Tooltip } from "@/components/ui/tooltip"
import { PanelLeft } from "lucide-react"
import { cn } from "@/lib/utils"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { useFocusTrap, useScrollLock } from "@/hooks/useModal"

// ─────────────────────────────────────────────────────────────────────────────
// Sidebar system
//  • Desktop: persistent rail that collapses to icons (state remembered).
//  • Mobile (<768px): off-canvas drawer, always shown expanded.
//  • Ctrl/⌘ B toggles whichever applies.
// Only ONE copy of the sidebar contents is ever mounted.
// ─────────────────────────────────────────────────────────────────────────────

const COLLAPSE_KEY = "pangat_sidebar_collapsed"
const MOBILE_QUERY = "(max-width: 767px)"

interface SidebarContextType {
  /** True only when the desktop rail is collapsed. The mobile drawer is never "collapsed". */
  collapsed: boolean
  isMobile: boolean
  mobileOpen: boolean
  setCollapsed: (v: boolean) => void
  setMobileOpen: (v: boolean) => void
  /** Toggles the drawer on mobile, the rail on desktop */
  toggle: () => void
  toggleMobile: () => void
  closeMobile: () => void
}

const SidebarContext = React.createContext<SidebarContextType>({
  collapsed: false,
  isMobile: false,
  mobileOpen: false,
  setCollapsed: () => {},
  setMobileOpen: () => {},
  toggle: () => {},
  toggleMobile: () => {},
  closeMobile: () => {},
})

// eslint-disable-next-line react-refresh/only-export-components
export function useSidebar() {
  return React.useContext(SidebarContext)
}

function useIsMobile() {
  const [m, setM] = React.useState(() => typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches)
  React.useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const on = () => setM(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return m
}

interface SidebarProviderProps {
  children: React.ReactNode
  defaultCollapsed?: boolean
}

const SidebarProvider = ({ children, defaultCollapsed = false }: SidebarProviderProps) => {
  const isMobile = useIsMobile()
  const [collapsedRaw, setCollapsedRaw] = React.useState(() => {
    try {
      const v = localStorage.getItem(COLLAPSE_KEY)
      // No saved choice: tablets / small laptops start with the slim rail so content gets the room
      return v === null ? defaultCollapsed || window.innerWidth < 1100 : v === "1"
    } catch {
      return defaultCollapsed
    }
  })
  const [mobileOpen, setMobileOpen] = React.useState(false)

  const setCollapsed = React.useCallback((v: boolean) => {
    setCollapsedRaw(v)
    try {
      localStorage.setItem(COLLAPSE_KEY, v ? "1" : "0")
    } catch {
      /* storage unavailable: still works for this session */
    }
  }, [])

  // Leaving mobile width must not leave the drawer "open"
  useOnChange(isMobile, (mobile) => {
    if (!mobile) setMobileOpen(false)
  })

  // Lock page scroll while the drawer is open
  useScrollLock(isMobile && mobileOpen)

  useEscapeKey(isMobile && mobileOpen, () => setMobileOpen(false))

  const toggle = React.useCallback(() => {
    if (isMobile) setMobileOpen((o) => !o)
    else setCollapsed(!collapsedRaw)
  }, [isMobile, collapsedRaw, setCollapsed])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [toggle])

  const value = React.useMemo<SidebarContextType>(
    () => ({
      collapsed: !isMobile && collapsedRaw,
      isMobile,
      mobileOpen,
      setCollapsed,
      setMobileOpen,
      toggle,
      toggleMobile: () => setMobileOpen((o) => !o),
      closeMobile: () => setMobileOpen(false),
    }),
    [isMobile, collapsedRaw, mobileOpen, setCollapsed, toggle]
  )

  return (
    <SidebarContext.Provider value={value}>
      <div className="flex h-dvh overflow-hidden bg-surface text-ink">{children}</div>
    </SidebarContext.Provider>
  )
}

const Sidebar = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
  const { collapsed, isMobile, mobileOpen, closeMobile } = useSidebar()
  const mobileRef = React.useRef<HTMLElement>(null)
  useFocusTrap(isMobile && mobileOpen, mobileRef)

  if (isMobile) {
    return (
      <>
        <div
          className={cn(
            "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300",
            mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
          )}
          onClick={closeMobile}
          aria-hidden="true"
        />
        <aside
          ref={mobileRef}
          aria-label="Navigation"
          aria-hidden={!mobileOpen}
          inert={!mobileOpen}
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex h-full w-[19rem] max-w-[86vw] flex-col rounded-r-[28px] bg-surface-mid shadow-[var(--float)] transition-transform duration-[280ms] ease-[var(--ease)]",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {children}
        </aside>
      </>
    )
  }

  return (
    <aside
      aria-label="Navigation"
      data-state={collapsed ? "collapsed" : "expanded"}
      className={cn(
        "relative z-30 flex h-full shrink-0 flex-col bg-surface-mid transition-[width] duration-[280ms] ease-[var(--ease)]",
        // collapsed rail must not clip popovers (account menu) that open beside it
        collapsed ? "w-24 overflow-visible" : "w-64 overflow-hidden",
        className
      )}
      {...props}
    >
      {children}
    </aside>
  )
}

const SidebarHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
  const { collapsed } = useSidebar()
  return (
    <div
      className={cn(
        "flex shrink-0 items-center py-4",
        collapsed ? "justify-center px-2" : "px-4",
        className
      )}
      {...props}
    />
  )
}

const SidebarContent = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex-1 overflow-y-auto overflow-x-hidden py-3", className)} {...props} />
)

const SidebarFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("shrink-0 p-3", className)} {...props} />
)

const SidebarGroup = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mb-3 px-2.5", className)} {...props} />
)

const SidebarGroupLabel = ({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => {
  const { collapsed } = useSidebar()
  // Collapsed: a hairline replaces the label so groups stay visually separated
  if (collapsed) return <div className="mx-5 mb-2 mt-1 h-px bg-line" aria-hidden />
  return (
    <p
      className={cn(
        "mb-1 px-4 py-1 text-sm font-medium text-ink-2",
        className
      )}
      {...props}
    />
  )
}

const SidebarMenu = ({ className, ...props }: React.HTMLAttributes<HTMLUListElement>) => (
  <ul className={cn("space-y-0.5", className)} {...props} />
)

const SidebarMenuItem = ({ className, ...props }: React.HTMLAttributes<HTMLLIElement>) => (
  <li className={cn("", className)} {...props} />
)

interface SidebarMenuButtonProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "onClick"> {
  isActive?: boolean
  tooltip?: string
  /** One word shown under the icon on the narrow rail */
  short?: string
  /** When set, renders a real link (right-click / middle-click / open in new tab all work) */
  href?: string
  onClick?: (e: React.MouseEvent<HTMLElement>) => void
}

/** Shared look of a menu entry: a pill, filled when it is the page you are on. */
// eslint-disable-next-line react-refresh/only-export-components
export const NAV_ITEM = "group/nav relative flex min-h-12 w-full cursor-pointer select-none items-center gap-3 rounded-full px-4 py-2 text-[15px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-leaf [&_svg]:h-5 [&_svg]:w-5"
// eslint-disable-next-line react-refresh/only-export-components
export const NAV_ON = "bg-mist font-semibold text-on-mist"
// eslint-disable-next-line react-refresh/only-export-components
export const NAV_OFF = "text-ink-2 hover:bg-surface-high hover:text-ink"
/** Tablet rail: icon with one word under it */
// eslint-disable-next-line react-refresh/only-export-components
export const NAV_RAIL = "min-h-14 flex-col justify-center gap-0.5 !rounded-[20px] px-0.5 py-1.5 text-center text-[13px] leading-4"

/** True for a plain left click, i.e. not "open in new tab/window" gestures. */
const isPlainClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

const SidebarMenuButton = React.forwardRef<HTMLElement, SidebarMenuButtonProps>(
  ({ className, isActive, children, tooltip, short, href, onClick, target, ...props }, ref) => {
    const { collapsed } = useSidebar()
    const cls = cn(
      NAV_ITEM,
      isActive ? NAV_ON : NAV_OFF,
      collapsed && NAV_RAIL,
      className
    )
    const wrap = (node: React.ReactElement) =>
      collapsed && tooltip ? (
        <Tooltip label={tooltip} side="right" className="flex w-full">
          {node}
        </Tooltip>
      ) : (
        node
      )
    const common = {
      "aria-label": collapsed ? tooltip : undefined,
      "aria-current": isActive ? ("page" as const) : undefined,
      "data-active": isActive ? "true" : undefined,
      className: cls,
    }
    if (href) {
      return wrap(
        <a
          ref={ref as React.Ref<HTMLAnchorElement>}
          href={href}
          target={target}
          rel={target === "_blank" ? "noreferrer" : undefined}
          {...common}
          {...props}
          onClick={(e) => {
            if (target === "_blank") {
              onClick?.(e)
              return
            }
            if (!isPlainClick(e)) return
            e.preventDefault()
            onClick?.(e)
          }}
        >
          {children}
          {collapsed && short && <span className="max-w-full truncate">{short}</span>}
        </a>
      )
    }
    return wrap(
      <button ref={ref as React.Ref<HTMLButtonElement>} type="button" {...common} onClick={onClick}>
        {children}
        {collapsed && short && <span className="max-w-full truncate">{short}</span>}
      </button>
    )
  }
)
SidebarMenuButton.displayName = "SidebarMenuButton"

/** Panel icon that opens/closes the sidebar. Lives in the top bar. */
const SidebarTrigger = ({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => {
  const { toggle, collapsed, isMobile, mobileOpen } = useSidebar()
  const expanded = isMobile ? mobileOpen : !collapsed
  return (
    <Tooltip label={expanded ? "Close sidebar" : "Open sidebar"} hint="Ctrl B" side="bottom">
    <button
      type="button"
      onClick={toggle}
      aria-label={expanded ? "Close sidebar" : "Open sidebar"}
      aria-expanded={expanded}
      className={cn(
        "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-2 hover:bg-surface-high hover:text-ink",
        className
      )}
      {...props}
    >
      <PanelLeft className="h-5 w-5" />
    </button>
    </Tooltip>
  )
}

const SidebarInset = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("console-glow flex min-w-0 flex-1 flex-col overflow-hidden", className)} {...props} />
)

export {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarInset,
}

import { guestMenuPath } from "@/lib/tableLink"
import { supportEmailLink, supportLink } from "@/config/support"
import '@/features/landing/landing.css'
import { Outlet, useNavigate, useLocation, Navigate } from "react-router"
import {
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
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar"
import {
  Lock,
  BarChart3,
  LineChart,
  LayoutGrid,
  UtensilsCrossed,
  Receipt,
  Settings,
  LogOut,
  Plus,
  MonitorSpeaker,
  ExternalLink,
  Smartphone,
  Loader2,
  Star,
  Boxes,
  CreditCard,
  Keyboard,
  Sparkles,
  LifeBuoy,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react"
import { useAdminStore } from "@/stores/useAdminStore"
import { useAuthStore } from "@/stores/useAuthStore"
import { lazy, Suspense, useState, useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { api } from "@/lib/api"
const AddOutletModal = lazy(() => import("./components/AddOutletModal").then((m) => ({ default: m.AddOutletModal })))
import { PangatLogo } from "@/components/ui/PangatLogo"
import { UserMenu, type MenuEntry } from "@/components/console/UserMenu"
import { TopBar } from "@/components/console/TopBar"
import { OutletSwitcher } from "@/components/console/OutletSwitcher"
const SettingsModal = lazy(() => import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal })))
const BillingModal = lazy(() => import("@/features/subscriptions/components/BillingModal").then((m) => ({ default: m.BillingModal })))
import { AnnouncementBanner } from "@/components/platform/AnnouncementBanner"
import { useAdminNotices } from "./useAdminNotices"
import { STATUS_META, useBilling } from "@/features/subscriptions/billing"
import { ConsoleOverlays } from "@/components/console/ConsoleOverlays"
import { useConsoleUi } from "@/components/console/useConsoleUi"
import type { CommandItem } from "@/components/console/types"
import type { Restaurant } from "@/types/domain"
import { watchConnection, useConnectionStore } from "@/lib/connection"
import { getSocket } from "@/lib/socket"

/** Which plan feature each page needs. Whether it is available is decided by the API (billing.isLocked), never by a plan name here. */
const NAV_FEATURE: Record<string, string> = { "/admin/reports": "ANALYTICS", "/admin/inventory": "INVENTORY" }

const OPERATIONS_NAV = [
  { label: "Dashboard", path: "/admin/dashboard", icon: BarChart3, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
  { label: "Floor & Tables", path: "/admin/tables", icon: LayoutGrid, roles: ["SUPER_OWNER", "STORE_MANAGER", "STEWARD", "CASHIER"] },
  { label: "Orders & Settlements", path: "/admin/orders", icon: Receipt, roles: ["SUPER_OWNER", "STORE_MANAGER", "CASHIER"] },
  { label: "Reports", path: "/admin/reports", icon: LineChart, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
] as const

const SUPPORT_NAV = { label: "Help & support", path: "/admin/support", icon: LifeBuoy, roles: ["SUPER_OWNER", "STORE_MANAGER"] } as const

const MANAGEMENT_NAV = [
  { label: "Menu & Modifiers", path: "/admin/menu", icon: UtensilsCrossed, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
  { label: "Inventory & Recipes", path: "/admin/inventory", icon: Boxes, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
  { label: "Feedback & Ratings", path: "/admin/feedback", icon: Star, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
  SUPPORT_NAV,
  // T-066: Settings (team, hours, payments, tax) had no sidebar entry, only the profile menu
  { label: "Settings", path: "/admin/settings", icon: Settings, roles: ["SUPER_OWNER", "STORE_MANAGER"] },
] as const

/** The Pangat team opens an outlet's console as its owner would see it; only the support desk is the restaurant's alone (the API refuses it) */
const canSeeNav = (item: { path: string; roles: readonly string[] }, role?: string) =>
  !role || (role === "PLATFORM_SUPER_ADMIN" ? item.path !== "/admin/support" : item.roles.includes(role))

const SUPPORT_WHATSAPP = supportLink("Hi Pangat team, I need help with my portal.")
const FEEDBACK_MAILTO = supportEmailLink("Pangat portal feedback")

/** "G then X" go-to shortcuts, keyed by the second key */
const GO_KEYS: Record<string, string> = {
  d: "/admin/dashboard",
  t: "/admin/tables",
  o: "/admin/orders",
  r: "/admin/reports",
  m: "/admin/menu",
  i: "/admin/inventory",
  b: "/admin/subscription",
  f: "/admin/feedback",
  s: "/admin/settings",
}
const GO_LABEL: Record<string, string> = {
  "/admin/dashboard": "G D",
  "/admin/tables": "G T",
  "/admin/orders": "G O",
  "/admin/reports": "G R",
  "/admin/menu": "G M",
  "/admin/inventory": "G I",
  "/admin/subscription": "G B",
  "/admin/feedback": "G F",
  "/admin/settings": "G S",
}

function AdminSidebarContent({ onOpenAddOutlet }: { onOpenAddOutlet: () => void }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { collapsed, closeMobile, setCollapsed } = useSidebar()

  const outlets = useAuthStore((s) => s.outlets)
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const setCurrentOutlet = useAuthStore((s) => s.setCurrentOutlet)
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const fetchDashboardData = useAdminStore((s) => s.fetchDashboardData)
  const tables = useAdminStore((s) => s.tables)
  const activeOrders = useAdminStore((s) => s.activeOrders)
  const setShortcuts = useConsoleUi((s) => s.setShortcuts)
  const setChangelog = useConsoleUi((s) => s.setChangelog)

  // Live counts shown beside the nav items they belong to
  const openOrders = activeOrders.filter((o) => o.orderStatus !== "COMPLETED" && o.orderStatus !== "CANCELLED").length
  const occupied = tables.filter((t) => t.status !== "VACANT").length
  const badgeFor = (path: string) => (path === "/admin/orders" ? openOrders : path === "/admin/tables" ? occupied : 0)

  // After any connection gap (socket reconnect, network back, device woke) re-read the open orders so the board never stays wrong
  const liveSlug = currentOutlet?.slug
  useEffect(() => {
    if (!liveSlug) return
    return watchConnection(getSocket(), () => void useAdminStore.getState().resyncOrders(liveSlug))
  }, [liveSlug])

  const setSettings = useConsoleUi((s) => s.setSettings)
  const setBilling = useConsoleUi((s) => s.setBilling)
  const billing = useBilling()

  // Settings and billing are owner/manager screens (the API refuses other roles), so other roles don't see them
  const canAdminOutlet = user?.role === "SUPER_OWNER" || user?.role === "STORE_MANAGER" || user?.role === "PLATFORM_SUPER_ADMIN"
  const menuEntries: MenuEntry[] = [
    ...(canAdminOutlet ? [
      { label: "Settings", icon: Settings, shortcut: "G S", onSelect: () => setSettings(true) },
      { label: "Plan & billing", icon: CreditCard, shortcut: "G B", onSelect: () => setBilling(true) },
    ] : []),
    { label: "Two-factor sign-in", icon: ShieldCheck, onSelect: () => navigate("/account/security") },
    { label: "Keyboard shortcuts", icon: Keyboard, shortcut: "?", onSelect: () => setShortcuts(true), divider: true },
    { label: "What’s new", icon: Sparkles, onSelect: () => setChangelog(true) },
    // the support desk is for owners and managers; other staff get the WhatsApp help every console page links to
    canSeeNav(SUPPORT_NAV, user?.role)
      ? { label: "Help & support", icon: LifeBuoy, onSelect: () => navigate("/admin/support"), divider: true }
      : { label: "Help & support", icon: LifeBuoy, href: SUPPORT_WHATSAPP, divider: true },
    { label: "Send feedback", icon: MessageSquareText, href: FEEDBACK_MAILTO },
    { label: "Sign out", icon: LogOut, danger: true, divider: true, onSelect: () => { logout(); navigate("/") } },
  ]


  const activeOutletName =
    currentOutlet?.name ||
    outlets[0]?.name ||
    user?.organizationName ||
    "Setup First Outlet"
  // T-070: preview a real indoor table (T01, T02, ...) and only once the table list has loaded
  const indoorTables = tables
    .filter((t) => /^T\d+$/i.test(t.tableNumber))
    .sort((a, b) => Number(a.tableNumber.replace(/\D/g, "")) - Number(b.tableNumber.replace(/\D/g, "")))
  const sampleTable = indoorTables[0] ?? tables[0] ?? null

  const handleSelectOutlet = (outlet: Restaurant) => {
    setCurrentOutlet(outlet)
    closeMobile()
    fetchDashboardData(outlet.slug)
  }

  const managementNav = MANAGEMENT_NAV.filter((item) => canSeeNav(item, user?.role))

  return (
    <>
      {/* Brand / Dynamic Outlet Switcher */}
      <SidebarHeader>
        <div className="flex items-center gap-2.5 w-full min-w-0">
          {collapsed ? (
            // On tablets the rail starts collapsed: the logo opens it, so the outlet in use and the switcher are one tap away
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title={`${currentOutlet?.name || activeOutletName || "Outlet"}: show outlets and menu`}
              aria-label={`Current outlet ${currentOutlet?.name || activeOutletName || ""}. Expand the sidebar to switch outlets`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-zinc-500/10"
            >
              <PangatLogo size="sm" className="shrink-0" />
            </button>
          ) : (
            <PangatLogo size="sm" className="shrink-0" />
          )}
          {!collapsed && (
            <OutletSwitcher
              outlets={outlets}
              current={currentOutlet}
              fallbackName={activeOutletName}
              onSelect={handleSelectOutlet}
              onAdd={user?.role === "SUPER_OWNER" || user?.role === "PLATFORM_SUPER_ADMIN" ? onOpenAddOutlet : undefined}
            />
          )}
        </div>
      </SidebarHeader>

      {/* Navigation */}
      <SidebarContent>
        {/* Group 1: Operations */}
        <SidebarGroup>
          <SidebarGroupLabel>Operations</SidebarGroupLabel>
          <SidebarMenu>
            {OPERATIONS_NAV.filter((item) => canSeeNav(item, user?.role)).map((item) => {
              const isActive = location.pathname === item.path
              return (
                <SidebarMenuItem key={item.path}>
                  <SidebarMenuButton
                    isActive={isActive}
                    tooltip={item.label}
                    href={item.path}
                    onClick={() => {
                      navigate(item.path)
                      closeMobile()
                    }}
                  >
                    <item.icon className="h-4 w-4 flex-shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1 text-left">{item.label}</span>
                        {NAV_FEATURE[item.path] && billing.isLocked(NAV_FEATURE[item.path]) && (
                          <Lock className="h-3 w-3 shrink-0 text-amber-300" aria-label="Not included in your plan" />
                        )}
                        {badgeFor(item.path) > 0 && (
                          <span className="min-w-5 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums text-emerald-300">
                            {badgeFor(item.path)}
                          </span>
                        )}
                      </>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>

        {/* Group 2: Management (nothing in it for floor staff) */}
        {managementNav.length > 0 && <SidebarGroup>
          <SidebarGroupLabel>Management</SidebarGroupLabel>
          <SidebarMenu>
            {managementNav.map((item) => {
              const isActive = location.pathname === item.path
              return (
                <SidebarMenuItem key={item.path}>
                  <SidebarMenuButton
                    isActive={isActive}
                    tooltip={item.label}
                    href={item.path}
                    onClick={() => {
                      navigate(item.path)
                      closeMobile()
                    }}
                  >
                    <item.icon className="h-4 w-4 flex-shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1 text-left">{item.label}</span>
                        {NAV_FEATURE[item.path] && billing.isLocked(NAV_FEATURE[item.path]) && (
                          <Lock className="h-3 w-3 shrink-0 text-amber-300" aria-label="Not included in your plan" />
                        )}
                        {badgeFor(item.path) > 0 && (
                          <span className="min-w-5 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums text-emerald-300">
                            {badgeFor(item.path)}
                          </span>
                        )}
                      </>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>}

        {/* Group 3: Live Stations */}
        <SidebarGroup>
          <SidebarGroupLabel>Live Stations</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Kitchen Display (KDS)"
                href={`/kds/${currentOutlet?.slug || "main"}`}
                target="_blank"
              >
                <MonitorSpeaker className="h-4 w-4 flex-shrink-0 text-amber-500 dark:text-amber-400" />
                {!collapsed && (
                  <span className="truncate flex items-center justify-between w-full">
                    <span>Kitchen KDS</span>
                    {billing.isLocked("KDS") && <Lock className="h-3 w-3 shrink-0 text-amber-300" aria-label="Not included in your plan" />}
                    <ExternalLink className="h-3 w-3 opacity-60 ml-1 text-zinc-400" />
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>

            {sampleTable && currentOutlet?.slug && (
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Guest menu preview"
                href={guestMenuPath(currentOutlet.slug, sampleTable.qrToken ? sampleTable.tableNumber : null, sampleTable.qrToken)}
                target="_blank"
              >
                <Smartphone className="h-4 w-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
                {!collapsed && (
                  <span className="truncate flex items-center justify-between w-full">
                    <span>Guest menu preview</span>
                    <ExternalLink className="h-3 w-3 opacity-60 ml-1 text-zinc-400" />
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer: account menu */}
      <SidebarFooter className="!p-2.5">
        {!collapsed && !billing.loading && billing.plan && (
          <button
            type="button"
            onClick={() => setBilling(true)}
            className="group mb-2 flex w-full items-center gap-3 rounded-xl border border-slate-900/[0.07] dark:border-white/[0.07] bg-slate-900/[0.03] dark:bg-white/[0.03] p-2.5 text-left transition-colors hover:border-slate-900/15 dark:hover:border-white/15 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06]"
          >
            <span className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_META[billing.status].tone === "good" ? "bg-emerald-400" : STATUS_META[billing.status].tone === "bad" ? "bg-rose-400" : "bg-amber-300")} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium text-slate-900 dark:text-white">{billing.plan.name}</span>
              <span className="block truncate text-[11px] text-slate-500 dark:text-zinc-500">
                {STATUS_META[billing.status].label}
                {billing.daysLeft !== null && billing.status === "TRIAL" ? ` · ${billing.daysLeft}d left` : ""}
              </span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-zinc-500 transition-colors group-hover:text-emerald-600 dark:group-hover:text-emerald-300">Manage</span>
          </button>
        )}
        <UserMenu
          name={user?.name || "Team member"}
          email={user?.email}
          roleLabel={(user?.role || "SUPER_OWNER").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
          entries={menuEntries}
          collapsed={collapsed}
        />
      </SidebarFooter>
    </>
  )
}

/** Persistent, honest status line when the trial/plan is ending or has lapsed. */
function SubscriptionBanner({ onManage }: { onManage: () => void }) {
  const b = useBilling()
  const role = useAuthStore((s) => s.user?.role)
  if (b.loading || !b.plan || role === "PLATFORM_SUPER_ADMIN") return null
  const lapsed = b.status === "EXPIRED" || b.status === "HALTED" || (b.status === "CANCELLED" && (b.daysLeft ?? 0) <= 0)
  const warn = b.status === "GRACE_PERIOD" || b.status === "PAST_DUE" || (b.status === "TRIAL" && b.daysLeft !== null && b.daysLeft <= 3 && b.daysLeft >= 0)
  if (!lapsed && !warn) return null
  return (
    <div role="status" className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5 text-[13px]", lapsed ? "border-rose-500/30 bg-rose-500/10 text-rose-900 dark:text-rose-100" : "border-amber-300/25 bg-amber-300/10 text-amber-900 dark:text-amber-100")}>
      <span>
        {lapsed
          ? "Your subscription has ended: guests can’t place new orders and editing is paused. Existing orders can still be settled."
          : b.status === "TRIAL"
            ? `Your free trial ends in ${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"}.`
            : "Your payment is overdue. Everything keeps working during the grace period."}
      </span>
      <button type="button" onClick={onManage} className="h-9 shrink-0 rounded-lg border border-current/30 px-3 font-medium hover:bg-slate-900/10 dark:hover:bg-white/10">
        {lapsed ? "Renew now" : "View plans"}
      </button>
    </div>
  )
}

function LiveConnectionBanner() {
  const connStatus = useConnectionStore((s) => s.status)
  if (connStatus !== "offline" && connStatus !== "reconnecting") return null
  return (
    <div role="alert" data-testid="admin-offline-banner" className="mb-3 rounded-xl border border-amber-500/40 bg-amber-100 dark:bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-200">
      {connStatus === "offline" ? "No internet." : "Lost the live connection."} New orders and payments may not show here until it returns. This page refreshes by itself.
    </div>
  )
}

export function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const outlets = useAuthStore((s) => s.outlets)
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const setCurrentOutlet = useAuthStore((s) => s.setCurrentOutlet)
  const user = useAuthStore((s) => s.user)
  const [addOutletOpen, setAddOutletOpen] = useState(false)
  const settingsOpen = useConsoleUi((s) => s.settings)
  const billingOpen = useConsoleUi((s) => s.billing)
  const notices = useAdminNotices((to) => navigate(to))
  const scrollRef = useRef<HTMLDivElement>(null)

  // The page scrolls inside this pane, so a route change must reset it (otherwise the next page opens half-way down)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  const isPlatformSuperAdmin = user?.role === "PLATFORM_SUPER_ADMIN"

  const [isResolvingOutlets, setIsResolvingOutlets] = useState(
    (!outlets || outlets.length === 0) && Boolean(user)
  )
  const [outletsFailed, setOutletsFailed] = useState(false)

  const [storedImpersonation, setImpersonatingOutlet] = useState<Restaurant | null>(() => {
    try {
      const stored = sessionStorage.getItem("pangat_impersonate_outlet")
      return stored ? JSON.parse(stored) : null
    } catch {
      return null
    }
  })
  const [impersonationError, setImpersonationError] = useState<string | null>(null)
  // "Viewing as" follows the link (?impersonate=... or ?outletId=...) as soon as that outlet is in the list, without waiting for an effect
  const impersonateParam = new URLSearchParams(location.search)
  const impersonateKey = impersonateParam.get("impersonate") || impersonateParam.get("outletId")
  const impersonatingOutlet = (isPlatformSuperAdmin && impersonateKey ? outlets.find((o) => o.id === impersonateKey || o.slug === impersonateKey) : undefined) ?? storedImpersonation

  // Auto-resolve outlets if empty on mount
  useEffect(() => {
    if ((!outlets || outlets.length === 0) && user) {
      // (isResolvingOutlets already starts true in exactly this situation)
      const resolveOutlets = async () => {
        let failed = false
        try {
          if (isPlatformSuperAdmin) {
            const allOutlets = await api.admin.listOutlets().catch(() => { failed = true; return [] })
            if (allOutlets && allOutlets.length > 0) {
              const formatted: Restaurant[] = allOutlets.map((o) => ({
                id: o.id,
                name: o.name,
                slug: o.slug,
                branchArea: o.branchArea || undefined,
                upiVpa: o.upiVpa || '',
                gstPercentage: o.gstPercentage || 5,
                isVegOnly: false,
              }))
              useAuthStore.getState().setOutlets(formatted)
              setCurrentOutlet(formatted[0])
              setImpersonatingOutlet(formatted[0])
              return
            }
          }

          const orgOutlets = await api.organizations.listOutlets().catch(() => { failed = true; return [] })
          if (orgOutlets && orgOutlets.length > 0) {
            useAuthStore.getState().setOutlets(orgOutlets)
            setCurrentOutlet(orgOutlets[0])
            return
          }

          if (user.restaurantSlug) {
            const single = await api.restaurants.get(user.restaurantSlug).catch(() => null)
            if (single && single.id) {
              useAuthStore.getState().setOutlets([single])
              setCurrentOutlet(single)
              return
            }
          }
        } finally {
          setOutletsFailed(failed)
          setIsResolvingOutlets(false)
        }
      }
      resolveOutlets()
    }
  }, [user?.id, outlets?.length, isPlatformSuperAdmin])

  // Impersonation & Tenant Isolation Router Enforcement
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const impersonateSlugOrId = params.get("impersonate") || params.get("outletId")

    if (isPlatformSuperAdmin) {
      if (impersonateSlugOrId) {
        const target = outlets.find((o) => o.id === impersonateSlugOrId || o.slug === impersonateSlugOrId)
        if (target) {
          setCurrentOutlet(target)
          sessionStorage.setItem("pangat_impersonate_outlet", JSON.stringify(target))
        } else {
          api.restaurants.get(impersonateSlugOrId).then((res) => {
            if (res && res.id) {
              setImpersonatingOutlet(res)
              setCurrentOutlet(res)
              sessionStorage.setItem("pangat_impersonate_outlet", JSON.stringify(res))
            } else {
              setImpersonationError(`Could not resolve restaurant '${impersonateSlugOrId}'`)
            }
          }).catch(() => {
            setImpersonationError(`Restaurant '${impersonateSlugOrId}' not found`)
          })
        }
      }
    } else if (user?.organizationId) {
      // Merchant Owner Scoping: strictly ensure currentOutlet belongs to user's organization
      if (currentOutlet && currentOutlet.organizationId && currentOutlet.organizationId !== user.organizationId) {
        const myOutlet = outlets.find((o) => o.organizationId === user.organizationId)
        if (myOutlet) {
          setCurrentOutlet(myOutlet)
        }
      }
    }
  }, [isPlatformSuperAdmin, location.search, currentOutlet?.id, user?.organizationId, outlets])

  useEffect(() => {
    if (currentOutlet?.slug) {
      useAdminStore.getState().fetchDashboardData(currentOutlet.slug)
    }
  }, [currentOutlet?.slug])

  // RBAC Enforcement: If role is CHEF or unauthenticated, redirect safely
  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (user?.role === "CHEF") {
    const chefSlug = currentOutlet?.slug || user?.restaurantSlug || "pangat"
    return <Navigate to={`/kds/${chefSlug}`} replace />
  }

  const visibleNav = [...OPERATIONS_NAV, ...MANAGEMENT_NAV].filter((n) => canSeeNav(n, user?.role))
  const goTo: Record<string, () => void> = {}
  Object.entries(GO_KEYS).forEach(([k, path]) => {
    if (visibleNav.some((n) => n.path === path)) goTo[k] = () => navigate(path)
  })
  const canAdminOutlet = user?.role === "SUPER_OWNER" || user?.role === "STORE_MANAGER" || user?.role === "PLATFORM_SUPER_ADMIN"
  const canAddOutlet = user?.role === "SUPER_OWNER" || user?.role === "PLATFORM_SUPER_ADMIN"
  if (canAdminOutlet) {
    goTo.s = () => useConsoleUi.getState().setSettings(true)
    goTo.b = () => useConsoleUi.getState().setBilling(true)
  }
  const pageTitle = visibleNav.find((n) => location.pathname.startsWith(n.path))?.label ||
    (location.pathname.startsWith("/admin/subscription") ? "Plan & billing" : location.pathname.startsWith("/admin/settings") ? "Settings" : "")
  const commandItems: CommandItem[] = [
    ...visibleNav.map((n) => ({
      id: n.path,
      label: n.label,
      group: "Go to",
      icon: n.icon,
      shortcut: GO_LABEL[n.path],
      run: () => navigate(n.path),
    })),
    {
      id: "kds",
      label: "Open kitchen display",
      group: "Stations",
      icon: MonitorSpeaker,
      keywords: "kds kitchen tickets",
      run: () => window.open(`/kds/${currentOutlet?.slug || "main"}`, "_blank"),
    },
    {
      id: "diner",
      label: "Preview guest menu",
      group: "Stations",
      icon: Smartphone,
      keywords: "diner qr customer",
      run: () => {
        const t = useAdminStore.getState().tables[0]
        window.open(guestMenuPath(currentOutlet?.slug || "main", t?.qrToken ? t.tableNumber : null, t?.qrToken), "_blank")
      },
    },
    ...outlets
      .filter((o) => o.slug !== currentOutlet?.slug)
      .map((o) => ({
        id: `outlet-${o.slug}`,
        label: `Switch to ${o.name}`,
        group: "Outlets",
        icon: LayoutGrid,
        keywords: "outlet branch",
        run: () => {
          setCurrentOutlet(o)
          useAdminStore.getState().fetchDashboardData(o.slug)
        },
      })),
    ...(canAdminOutlet ? [
      { id: "settings", label: "Settings", group: "Account", icon: Settings, shortcut: "G S", keywords: "outlet gst upi alerts", run: () => useConsoleUi.getState().setSettings(true) },
      { id: "billing", label: "Plan & billing", group: "Account", icon: CreditCard, shortcut: "G B", keywords: "subscription invoice gst payment", run: () => useConsoleUi.getState().setBilling(true) },
      { id: "billing-console", label: "Open billing console", group: "Account", icon: CreditCard, keywords: "invoices plans usage", run: () => navigate("/admin/subscription") },
    ] : []),
    ...(canAddOutlet ? [{ id: "add-outlet", label: "Add a new outlet", group: "Outlets", icon: Plus, keywords: "branch", run: () => setAddOutletOpen(true) }] : []),
    { id: "shortcuts", label: "Keyboard shortcuts", group: "Help", icon: Keyboard, shortcut: "?", run: () => useConsoleUi.getState().setShortcuts(true) },
    { id: "changelog", label: "What’s new", group: "Help", icon: Sparkles, keywords: "changelog updates", run: () => useConsoleUi.getState().setChangelog(true) },
    { id: "support", label: "Help & support", group: "Help", icon: LifeBuoy, keywords: "ticket contact issue bug complaint", run: () => (canSeeNav(SUPPORT_NAV, user?.role) ? navigate("/admin/support") : void window.open(SUPPORT_WHATSAPP, "_blank", "noopener")) },
  ]
  const shortcutRows = [
    { keys: "Ctrl K", label: "Open the command palette" },
    { keys: "?", label: "Show keyboard shortcuts" },
    ...visibleNav.filter((n) => GO_LABEL[n.path]).map((n) => ({ keys: GO_LABEL[n.path], label: `Go to ${n.label}` })),
    ...(canAdminOutlet ? [{ keys: "G S", label: "Open settings" }, { keys: "G B", label: "Open plan & billing" }] : []),
    { keys: "Ctrl B", label: "Show or hide the sidebar" },
  ]

  const handleExitImpersonation = () => {
    sessionStorage.removeItem("pangat_impersonate_outlet")
    setImpersonatingOutlet(null)
    navigate("/super-admin", { replace: true })
  }

  // still resolving only while there really are no outlets yet
  if (isResolvingOutlets && (!outlets || outlets.length === 0)) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-zinc-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
          <span>Synchronizing restaurant operations...</span>
        </div>
      </div>
    )
  }

  return (
    <SidebarProvider>
      <Sidebar>
        <AdminSidebarContent onOpenAddOutlet={() => setAddOutletOpen(true)} />
      </Sidebar>
      <SidebarInset>
        <TopBar
          trail={["Admin", ...(pageTitle ? [pageTitle] : [])]}
          mobileTitle={currentOutlet?.name || "Pangat"}
          notices={notices.items}
          noticesLoading={notices.loading}
          noticesFailed={notices.failed}
          feedbackHref={FEEDBACK_MAILTO}
          helpHref={SUPPORT_WHATSAPP}
        />

        <SubscriptionBanner onManage={() => navigate("/admin/subscription")} />

        {/* Impersonation Error Alert */}
        {isPlatformSuperAdmin && impersonationError && (
          <div className="bg-rose-500/15 border-b border-rose-500/30 text-rose-300 px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
            <span>{impersonationError}</span>
            <button
              type="button"
              onClick={() => {
                setImpersonationError(null)
                navigate('/super-admin')
              }}
              className="text-xs underline hover:text-slate-900 dark:hover:text-white"
            >
              Return to Super Admin
            </button>
          </div>
        )}
        {/* Impersonation Banner for Super-Admin */}
        {isPlatformSuperAdmin && impersonatingOutlet && (
          <div className="sticky top-0 z-50 bg-amber-400 text-zinc-950 px-4 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 border-b border-amber-500 shadow-md">
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-[10px] bg-black text-white px-2 py-0.5 rounded uppercase tracking-wider font-mono">
                Super-Admin Impersonation Mode
              </span>
              <span>
                Viewing as <strong>{impersonatingOutlet.name}</strong>{" "}
                <span className="opacity-75">
                  ({impersonatingOutlet.branchArea || impersonatingOutlet.slug})
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={handleExitImpersonation}
              className="px-3 py-1 bg-black text-white hover:bg-zinc-800 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
            >
              Exit Impersonation
            </button>
          </div>
        )}

        {/* Guided banner if brand has no outlets configured yet */}
        {(!outlets || outlets.length === 0) && !isPlatformSuperAdmin && (
          <div className="bg-emerald-500/10 dark:bg-emerald-950/60 border-b border-emerald-500/20 px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
            <div className="flex items-center gap-2.5">
              <PangatLogo size="sm" className="shrink-0" />
              <div>
                <p className="font-bold text-zinc-900 dark:text-white">{outletsFailed ? "Your outlets could not be loaded" : "Welcome to Pangat Hospitality!"}</p>
                <p className="text-[11px] text-zinc-600 dark:text-emerald-300/80">{outletsFailed ? "Nothing has been deleted. Check your connection and try again." : "No outlet has been set up yet. Add your first one to print table QR codes and take orders."}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (outletsFailed ? window.location.reload() : setAddOutletOpen(true))}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl transition-all cursor-pointer shadow-sm shrink-0 flex items-center gap-1.5"
            >
              {!outletsFailed && <Plus className="w-3.5 h-3.5" />}
              <span>{outletsFailed ? "Try again" : "Set up your outlet"}</span>
            </button>
          </div>
        )}
        <AnnouncementBanner />
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <LiveConnectionBanner />
          {/* a page's half-typed form, filters and open drawers belong to one outlet: start it afresh for another */}
          <Outlet key={currentOutlet?.id} />
        </div>
      </SidebarInset>

      <ConsoleOverlays items={commandItems} goTo={goTo} shortcutRows={shortcutRows} />
      {/* Heavy dialogs load on first open instead of with the console */}
      <Suspense fallback={null}>
        {settingsOpen && <SettingsModal />}
        {billingOpen && <BillingModal />}
        {addOutletOpen && <AddOutletModal open onClose={() => setAddOutletOpen(false)} />}
      </Suspense>
    </SidebarProvider>
  )
}

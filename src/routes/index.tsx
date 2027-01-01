import { lazy, Suspense } from "react"
import { createBrowserRouter, Navigate, useLocation, useNavigate, useParams } from "react-router"
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary"
import { RoleGuard } from "@/components/RoleGuard"
import { Loader2, MapPinOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty"
import { useAuthStore } from "@/stores/useAuthStore"
import type { UserRole } from "@/types/domain"

const PageLoadingFallback = () => (
  <div role="status" className="grid min-h-dvh place-items-center bg-surface text-ink-2">
    <p className="flex items-center gap-3 text-base"><Loader2 className="h-6 w-6 animate-spin text-leaf" /> Loading…</p>
  </div>
)

const Lazy = (Component: React.ComponentType) => (
  <Suspense fallback={<PageLoadingFallback />}>
    <Component />
  </Suspense>
)

// Landing & Auth
// Who may open which admin screen (mirrors the API's role checks; the API enforces them again on every call)
const OWNER_MANAGER: UserRole[] = ["SUPER_OWNER", "STORE_MANAGER", "PLATFORM_SUPER_ADMIN"]
const FLOOR_STAFF: UserRole[] = [...OWNER_MANAGER, "STEWARD", "CASHIER"]
const ORDER_STAFF: UserRole[] = [...OWNER_MANAGER, "CASHIER"]
const ANY_STAFF: UserRole[] = [...FLOOR_STAFF, "CHEF"]
const guard = (roles: UserRole[], el: React.ReactNode) => <RoleGuard allowedRoles={roles}>{el}</RoleGuard>
/** Screens drawn dark-first: the `df` scope remaps their zinc/white colours for light mode (see index.css). */
const df = (el: React.ReactNode) => <div className="df contents">{el}</div>

/** Each role lands on the first screen it is allowed to use. */
function AdminHome() {
  const role = useAuthStore((s) => s.user?.role)
  const to = role === "CASHIER" ? "/admin/orders" : role === "STEWARD" ? "/admin/tables" : "/admin/dashboard"
  return <Navigate to={to} replace />
}

const LandingPage = lazy(() => import("@/features/landing").then((m) => ({ default: m.LandingPage })))
const PrivacyPage = lazy(() => import("@/features/legal").then((m) => ({ default: m.PrivacyPage })))
const TermsPage = lazy(() => import("@/features/legal").then((m) => ({ default: m.TermsPage })))
const ChangePasswordPage = lazy(() => import("@/features/auth/ChangePasswordPage").then((m) => ({ default: m.ChangePasswordPage })))
const SecurityPage = lazy(() => import("@/features/account/SecurityPage").then((m) => ({ default: m.SecurityPage })))
const LoginPage = lazy(() => import("@/features/auth/LoginPage").then((m) => ({ default: m.LoginPage })))

// Kitchen PIN sign-in now lives on /login (Kitchen PIN tab). Keep old /kds-login links working.
function KdsLoginRedirect() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  params.set("tab", "pin")
  return <Navigate to={`/login?${params.toString()}`} replace />
}

// Super Admin
const SuperAdminLayout = lazy(() => import("@/features/super-admin").then((m) => ({ default: m.SuperAdminLayout })))
const saPage = (name: string) => lazy(() => import("@/features/super-admin").then((m) => ({ default: (m as unknown as Record<string, React.ComponentType>)[name] })))
const SaOverview = saPage("OverviewPage")
const SaRestaurants = saPage("RestaurantsPage")
const SaRestaurantProfile = saPage("RestaurantProfilePage")
const SaOutlets = saPage("OutletsPage")
const SaLeads = saPage("LeadsPage")
const SaSubscriptions = saPage("SubscriptionsPage")
const SaPayments = saPage("PaymentsPage")
const SaUsers = saPage("UsersPage")
const SaSupport = saPage("SupportPage")
const SaCommunications = saPage("CommunicationsPage")
const SaMonitoring = saPage("MonitoringPage")
const SaAudit = saPage("AuditPage")
const SaPrivacy = saPage("PrivacyRequestsPage")
const SaSettings = saPage("SettingsPage")
const SaGate = lazy(() => import("@/features/super-admin/PermGate").then((m) => ({ default: m.PermGate })))
const sa = (perm: string, C: React.ComponentType) => (
  <Suspense fallback={<PageLoadingFallback />}>
    <SaGate perm={perm}><C /></SaGate>
  </Suspense>
)

// Diner Flow
const DinerMenuPage = lazy(() => import("@/features/diner").then((m) => ({ default: m.DinerMenuPage })))
const DinerOrderTrackingPage = lazy(() => import("@/features/diner").then((m) => ({ default: m.DinerOrderTrackingPage })))

function MenuWithoutTable() {
  const { restaurantSlug = "" } = useParams()
  return <Navigate to={`/r/${encodeURIComponent(restaurantSlug)}/t/takeaway`} replace />
}

// KDS Station
const KDSPage = lazy(() => import("@/features/kds").then((m) => ({ default: m.KDSPage })))

// Merchant Admin Portal
const AdminLayout = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminLayout })))
const AdminDashboardPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminDashboardPage })))
const AdminTablesPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminTablesPage })))
const AdminMenuPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminMenuPage })))
const AdminOrdersPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminOrdersPage })))
const AdminReportsPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminReportsPage })))
const AdminFeedbackPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminFeedbackPage })))
const AdminSettingsPage = lazy(() => import("@/features/admin").then((m) => ({ default: m.AdminSettingsPage })))
const AdminInventoryPage = lazy(() => import("@/features/inventory").then((m) => ({ default: m.AdminInventoryPage })))
const AdminSupportPage = lazy(() => import("@/features/support").then((m) => ({ default: m.AdminSupportPage })))
const AdminSubscriptionPage = lazy(() => import("@/features/subscriptions").then((m) => ({ default: m.AdminSubscriptionPage })))

/** An address that leads nowhere: says so, with one way on */
function NotFound({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[70dvh] items-center justify-center bg-surface text-ink">
      <EmptyState tone="quiet" icon={MapPinOff} title="This page does not exist" action={<Button onClick={() => navigate(to)}>{label}</Button>}>The address may be old or mistyped.</EmptyState>
    </div>
  )
}

export const router = createBrowserRouter([
  // ─── Public / Landing ────────────────────────────────────────────────────
  {
    path: "/",
    element: Lazy(LandingPage),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/privacy",
    element: Lazy(PrivacyPage),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/terms",
    element: Lazy(TermsPage),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/onboarding",
    element: <Navigate to="/?demo=true" replace />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/login",
    element: df(Lazy(LoginPage)),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/change-password",
    element: df(Lazy(ChangePasswordPage)),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/account/security",
    element: df(Lazy(SecurityPage)),
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/kds-login",
    element: <KdsLoginRedirect />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: "/signup",
    element: <Navigate to="/?demo=true" replace />,
    errorElement: <RouteErrorBoundary />,
  },

  // ─── Super-Admin / Platform Operations Portal ────────────────────────────
  {
    path: "/super-admin",
    element: Lazy(SuperAdminLayout),
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: sa("dashboard.view", SaOverview) },
      { path: "restaurants", element: sa("restaurants.view", SaRestaurants) },
      { path: "restaurants/:id", element: sa("restaurants.view", SaRestaurantProfile) },
      { path: "outlets", element: sa("restaurants.view", SaOutlets) },
      { path: "leads", element: sa("leads.manage", SaLeads) },
      { path: "subscriptions", element: sa("subscriptions.view", SaSubscriptions) },
      { path: "payments", element: sa("payments.view", SaPayments) },
      { path: "users", element: sa("users.view", SaUsers) },
      { path: "support", element: sa("support.view", SaSupport) },
      { path: "communications", element: sa("notifications.view", SaCommunications) },
      { path: "monitoring", element: sa("monitoring.view", SaMonitoring) },
      { path: "privacy", element: sa("privacy.view", SaPrivacy) },
      { path: "audit", element: sa("audit.view", SaAudit) },
      { path: "settings", element: sa("settings.view", SaSettings) },
      { path: "*", element: <Navigate to="/super-admin" replace /> },
    ],
  },
  {
    path: "/r/:restaurantSlug/t/:tableId",
    element: df(Lazy(DinerMenuPage)),
    errorElement: <RouteErrorBoundary />,
  },
  // The short form of a menu link, as an owner would share it: the menu without a table
  { path: "/r/:restaurantSlug", element: <MenuWithoutTable />, errorElement: <RouteErrorBoundary /> },
  { path: "/r/:restaurantSlug/t", element: <MenuWithoutTable />, errorElement: <RouteErrorBoundary /> },
  {
    path: "/r/:restaurantSlug/order/:orderId",
    element: df(Lazy(DinerOrderTrackingPage)),
    errorElement: <RouteErrorBoundary />,
  },

  // ─── KDS (Kitchen Display System) ────────────────────────────────────────
  {
    path: "/kds/:restaurantSlug",
    element: df(Lazy(KDSPage)),
    errorElement: <RouteErrorBoundary />,
  },

  // ─── Admin Portal (wrapped in AdminLayout with sidebar) ──────────────────
  {
    path: "/admin",
    element: Lazy(AdminLayout),
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        index: true,
        element: <AdminHome />,
      },
      {
        path: "dashboard",
        element: guard(OWNER_MANAGER, Lazy(AdminDashboardPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "tables",
        element: guard(FLOOR_STAFF, Lazy(AdminTablesPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "menu",
        element: guard(OWNER_MANAGER, Lazy(AdminMenuPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "orders",
        element: guard(ORDER_STAFF, Lazy(AdminOrdersPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "inventory",
        element: guard(OWNER_MANAGER, Lazy(AdminInventoryPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "support",
        element: guard(["SUPER_OWNER", "STORE_MANAGER"], Lazy(AdminSupportPage)),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "subscription",
        element: guard(OWNER_MANAGER, df(Lazy(AdminSubscriptionPage))),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "reports",
        element: guard(OWNER_MANAGER, df(Lazy(AdminReportsPage))),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "feedback",
        element: guard(OWNER_MANAGER, df(Lazy(AdminFeedbackPage))),
        errorElement: <RouteErrorBoundary />,
      },
      {
        path: "settings",
        element: guard(ANY_STAFF, df(Lazy(AdminSettingsPage))),
        errorElement: <RouteErrorBoundary />,
      },
      // T-070: an unknown console address stays inside the console instead of dropping a signed-in owner on the marketing page
      { path: "*", element: <NotFound to="/admin" label="Go to your dashboard" /> },
    ],
  },

  // ─── Fallback ─────────────────────────────────────────────────────────────
  {
    path: "*",
    element: <NotFound to="/" label="Go home" />,
  },
])

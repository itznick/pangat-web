import { Activity, BarChart3, Bell, Building2, CreditCard, Inbox, LifeBuoy, ScrollText, ShieldCheck, Settings2, Store, Users, Wallet } from 'lucide-react'
import type { ElementType } from 'react'

export interface NavItem { id: string; label: string; to: string; icon: ElementType; perm: string; key: string; end?: boolean }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: 'Overview', items: [{ id: 'overview', label: 'Overview', to: '/super-admin', icon: BarChart3, perm: 'dashboard.view', key: 'o', end: true }] },
  {
    label: 'Customers',
    items: [
      { id: 'restaurants', label: 'Restaurants', to: '/super-admin/restaurants', icon: Building2, perm: 'restaurants.view', key: 'r' },
      { id: 'outlets', label: 'Outlets', to: '/super-admin/outlets', icon: Store, perm: 'restaurants.view', key: 'b' },
      { id: 'leads', label: 'Leads', to: '/super-admin/leads', icon: Inbox, perm: 'leads.manage', key: 'l' },
    ],
  },
  {
    label: 'Money',
    items: [
      { id: 'subscriptions', label: 'Plans', to: '/super-admin/subscriptions', icon: CreditCard, perm: 'subscriptions.view', key: 's' },
      { id: 'payments', label: 'Payments', to: '/super-admin/payments', icon: Wallet, perm: 'payments.view', key: 'p' },
    ],
  },
  {
    label: 'People',
    items: [
      { id: 'users', label: 'Users', to: '/super-admin/users', icon: Users, perm: 'users.view', key: 'u' },
      { id: 'support', label: 'Support', to: '/super-admin/support', icon: LifeBuoy, perm: 'support.view', key: 't' },
      { id: 'communications', label: 'Messages', to: '/super-admin/communications', icon: Bell, perm: 'notifications.view', key: 'c' },
    ],
  },
  {
    label: 'Behind the scenes',
    items: [
      { id: 'monitoring', label: 'Monitoring', to: '/super-admin/monitoring', icon: Activity, perm: 'monitoring.view', key: 'm' },
      { id: 'privacy', label: 'Privacy', to: '/super-admin/privacy', icon: ShieldCheck, perm: 'privacy.view', key: 'v' },
      { id: 'audit', label: 'Audit log', to: '/super-admin/audit', icon: ScrollText, perm: 'audit.view', key: 'a' },
      { id: 'settings', label: 'Settings', to: '/super-admin/settings', icon: Settings2, perm: 'settings.view', key: 'e' },
    ],
  },
]
export const ALL_NAV = NAV.flatMap((g) => g.items)

/** Old ?tab= links keep working. */
export const LEGACY_TABS: Record<string, string> = {
  overview: '/super-admin', leads: '/super-admin/leads', organizations: '/super-admin/restaurants', outlets: '/super-admin/outlets',
  subscriptions: '/super-admin/subscriptions', health: '/super-admin/monitoring',
}

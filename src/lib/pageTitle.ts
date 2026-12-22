const SITE = 'Pangat | QR table ordering and kitchen display for restaurants'

const EXACT: Record<string, string> = {
  '/login': 'Sign in',
  '/change-password': 'Change password',
  '/account/security': 'Account security',
  '/privacy': 'Privacy notice',
  '/terms': 'Terms of service',
}
const ADMIN: Record<string, string> = {
  dashboard: 'Dashboard', tables: 'Floor & Tables', orders: 'Orders', menu: 'Menu', reports: 'Reports', feedback: 'Feedback',
  settings: 'Settings', inventory: 'Inventory', support: 'Support', subscription: 'Subscription',
}

const words = (s: string) => {
  const t = s.replace(/-/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** The browser tab title for an address, so several open tabs (orders, kitchen, menu) can be told apart. */
export function pageTitle(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (EXACT[path]) return `${EXACT[path]} | Pangat`
  const [area, page] = path.split('/').filter(Boolean)
  if (area === 'admin') return `${ADMIN[page ?? 'dashboard'] ?? 'Console'} | Pangat`
  if (area === 'super-admin') return `${page ? words(page) : 'Overview'} | Pangat control centre`
  if (area === 'kds') return 'Kitchen display | Pangat'
  return SITE
}

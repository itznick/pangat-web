// ─────────────────────────────────────────────────────────────────────────────
// RoleGuard – Access Control & Station Locking Component
// Enforces permissions for SUPER_OWNER, STORE_MANAGER, CHEF, STEWARD.
// ─────────────────────────────────────────────────────────────────────────────

import * as React from 'react'
import { Navigate } from 'react-router'
import { useAuthStore } from '@/stores/useAuthStore'
import type { UserRole } from '@/types/domain'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { Banner } from '@/components/ui/status'

const ROLE_WORD: Record<string, string> = { SUPER_OWNER: 'owner', STORE_MANAGER: 'manager', CASHIER: 'cashier', STEWARD: 'steward', CHEF: 'chef', PLATFORM_SUPER_ADMIN: 'Pangat team' }

interface RoleGuardProps {
  allowedRoles?: UserRole[]
  children: React.ReactNode
  fallback?: React.ReactNode
  /** If true, shows inline permission denied banner instead of full screen */
  inline?: boolean
}

export function RoleGuard({
  allowedRoles,
  children,
  fallback,
  inline = false,
}: RoleGuardProps) {
  const user = useAuthStore((s) => s.user)
  const currentOutlet = useAuthStore((s) => s.currentOutlet)
  const outletSlug = currentOutlet?.slug || user?.restaurantSlug || ''

  // If user role is CHEF and accessing an owner/manager screen, redirect directly to KDS station
  if (user?.role === 'CHEF') {
    return <Navigate to={outletSlug ? `/kds/${outletSlug}` : '/login'} replace />
  }

  // If no role restrictions are defined, allow access
  if (!allowedRoles || allowedRoles.length === 0) {
    return <>{children}</>
  }

  const currentRole = user?.role || 'SUPER_OWNER'
  const isAllowed = allowedRoles.includes(currentRole)

  if (isAllowed) {
    return <>{children}</>
  }

  // If custom fallback provided
  if (fallback) {
    return <>{fallback}</>
  }

  const needed = allowedRoles.filter((r) => r !== 'PLATFORM_SUPER_ADMIN').map((r) => ROLE_WORD[r] ?? r.toLowerCase()).join(' or ')
  if (inline) return <Banner tone="quiet" icon={Lock} title={`Only the ${needed} can use this`}>Ask them if you need it.</Banner>

  return (
    <section className="grid min-h-[60vh] place-items-center p-4">
      <EmptyState
        tone="stop"
        icon={Lock}
        title="You cannot open this page"
        action={<Button onClick={() => window.history.back()}>Go back</Button>}
      >
        It is for the {needed}. You are signed in as {ROLE_WORD[currentRole] ?? currentRole.toLowerCase()}.
      </EmptyState>
    </section>
  )
}

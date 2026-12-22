import type { Order, UserRole } from '../types/domain'

/** Roles the API lets hand an order over (send it out, mark it served or delivered). The kitchen role is not one of them. */
export const canHandOver = (role?: UserRole | string | null): boolean =>
  role === 'STEWARD' || role === 'STORE_MANAGER' || role === 'SUPER_OWNER' || role === 'PLATFORM_SUPER_ADMIN'

/**
 * Can this order be closed as served? Mirrors the API: only a ready dine-in or takeaway order whose bill is no longer open.
 * Deliveries are closed with "Delivered" once they are out.
 */
export const canCloseAsServed = (o: Pick<Order, 'orderStatus' | 'orderType' | 'paymentStatus'>): boolean =>
  o.orderStatus === 'READY' && o.orderType !== 'DELIVERY' && o.paymentStatus !== 'PENDING' && o.paymentStatus !== 'FAILED'

/** Sales totals and guest reviews: owners and managers only, as in the API. */
export const canReadReports = (role?: UserRole | string | null): boolean =>
  role === 'SUPER_OWNER' || role === 'STORE_MANAGER' || role === 'PLATFORM_SUPER_ADMIN'

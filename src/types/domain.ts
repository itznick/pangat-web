// ─────────────────────────────────────────────────────────────────────────────
// Pangat – Core Domain Types
// Aligned with upcoming NestJS entity contracts.
// All string-union enums use SCREAMING_SNAKE_CASE to match backend.
// ─────────────────────────────────────────────────────────────────────────────

// ── Restaurant ────────────────────────────────────────────────────────────────

export type UserRole = 'PLATFORM_SUPER_ADMIN' | 'SUPER_OWNER' | 'STORE_MANAGER' | 'CHEF' | 'STEWARD' | 'CASHIER'

export interface Organization {
  id: string
  name: string
  ownerId?: string
  createdAt?: string
  updatedAt?: string
  outlets?: Restaurant[]
}

export interface StaffUser {
  id: string
  name: string
  email: string
  role: UserRole
  isPlatformAdmin?: boolean
  /** Platform administrators only: OWNER, ADMIN, FINANCE, SUPPORT or ANALYST, and the permissions the server granted */
  platformRole?: string | null
  platformPermissions?: string[]
  organizationId?: string
  organizationName?: string
  restaurantId?: string | null
  restaurantSlug?: string
  pinCode?: string
  /** True after a temporary or someone-else-chosen password: only the "choose a new password" screen works until it is changed */
  mustChangePassword?: boolean
  /** Authenticator-app sign-in is on for this account */
  totpEnabled?: boolean
  /** A platform administrator who must turn on two-factor before using anything else */
  mustEnrollTotp?: boolean
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export interface DayHours {
  closed: boolean
  /** 24h "HH:mm" */
  open: string
  close: string
}

/** Only take orders at the restaurant. Guests receive it without the outlet's point (latitude / longitude absent). */
export interface OutletGeofence {
  enabled: boolean
  latitude: number | null
  longitude: number | null
  radiusMeters: number
  /** Takeaway is checked too (delivery never is) */
  includeTakeaway: boolean
}

/** Per-outlet operating rules. Mirrors the API's OutletOperations. */
export interface OutletOperations {
  acceptingOrders: boolean
  pausedMessage: string
  enforceHours: boolean
  hours: Record<DayKey, DayHours>
  orderTypes: { dineIn: boolean; takeaway: boolean; delivery: boolean }
  /** `online` = guests can pay by card/UPI/netbanking into the restaurant's own Razorpay account (needs a connected account) */
  payments: { upi: boolean; payAtCounter: boolean; cod: boolean; online: boolean }
  avgPrepMinutes: number
  receiptFooter: string
  /** Stewards may mark bills as paid (off by default: the cashier, manager or owner settles) */
  stewardCanSettle: boolean
  /** Delivery pricing set by the outlet. The server charges exactly this; screens only display it. */
  delivery: { feeRupees: number; minOrderRupees: number }
  geofence: OutletGeofence
}

/** Computed by the API: is the outlet taking orders right now? */
export interface OrderingStatus {
  accepting: boolean
  reason: 'paused' | 'closed' | null
  message: string | null
  today: DayHours | null
}

export interface Restaurant {
  id: string
  organizationId?: string
  name: string
  slug: string
  branchArea?: string
  /** When the owner confirmed the UPI ID belongs to the business (null = unconfirmed: guests are not offered UPI) */
  upiVpaConfirmedAt?: string | null
  /** UPI Virtual Payment Address, e.g. pangat.bandra@icici */
  upiVpa: string
  /** GST percentage applied at checkout, e.g. 5 */
  gstPercentage: number
  /** Service charge % on subtotal (0 = none) */
  serviceChargePercentage?: number
  isVegOnly: boolean
  isActive?: boolean
  gstin?: string | null
  /** 14-digit FSSAI licence number printed on every bill */
  fssaiLicense?: string | null
  hsnSac?: string
  phone?: string
  email?: string
  kdsNewOrderAlert?: boolean
  orderReadyChime?: boolean
  outOfStockNotification?: boolean
  autoDeductInventory?: boolean
  operations?: Partial<OutletOperations> | null
  /** Only present on the public menu response */
  ordering?: OrderingStatus
  /** Public menu only: what the API checks on a guest order. Absent on older APIs, which refuse the matching fields. */
  guestChecks?: { tableKey: boolean; verify: 'EMAIL' | null }
}

// ── Table ─────────────────────────────────────────────────────────────────────

export type TableStatus = 'VACANT' | 'OCCUPIED' | 'PREPPING' | 'SERVED'

export interface Table {
  id: string
  restaurantId: string
  tableNumber: string
  qrCodeUrl: string
  /** The secret part of the table's QR code. Only owners and managers receive it. */
  qrToken?: string | null
  status: TableStatus
}

// ── Menu ──────────────────────────────────────────────────────────────────────

export interface ModifierOption {
  name: string
  /** Additional price on top of base item price */
  price: number
}

export interface Modifier {
  id: string
  name: string
  /** SINGLE = radio group (choose one), MULTIPLE = checkbox group (choose many) */
  type: 'SINGLE' | 'MULTIPLE'
  isRequired: boolean
  options: ModifierOption[]
}

export interface MenuItem {
  id: string
  /** Foreign key → MenuCategory.id */
  categoryId: string
  name: string
  description: string
  price: number
  isVeg: boolean
  isAvailable: boolean
  /** Emoji character used in lieu of a real URL in mock data */
  imageUrl: string
  isPopular?: boolean
  modifiers: Modifier[]
}

// ── Order ─────────────────────────────────────────────────────────────────────

export interface SelectedModifier {
  name: string
  price: number
  /** The add-on group's id, so the server never confuses two groups that share an option name */
  modifierId?: string
  /** Group name, recorded by the server on placed orders */
  group?: string
}

export interface OrderItem {
  menuItemId: string
  name: string
  /** Base price at time of order placement (snapshot) */
  price: number
  quantity: number
  selectedModifiers: SelectedModifier[]
  notes?: string
}

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUND_PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED'

export type PaymentMethod = 'UPI_INSTANT' | 'PAY_AT_COUNTER' | 'COD' | 'ONLINE'

export type OrderStatus = 'RECEIVED' | 'PREPARING' | 'READY' | 'DISPATCHED' | 'COMPLETED' | 'CANCELLED'

export interface OrderFeedback {
  rating: number
  tags: string[]
  comment?: string
  submittedAt: Date | string
}

export interface CustomerReviewItem {
  id: string
  orderId?: string
  tableNumber: string
  rating: number
  tags: string[]
  comment?: string
  createdAt: string | Date
}

export interface CustomerFeedbackSummary {
  restaurantSlug: string
  restaurantName: string
  averageRating: number
  totalCount: number
  ratingBreakdown: Record<number, number>
  tagCounts: Record<string, number>
  recentReviews: CustomerReviewItem[]
}

export interface OrderQueryParams {
  restaurantSlug?: string
  status?: string
  paymentStatus?: string
  startDate?: string
  endDate?: string
  page?: number
  limit?: number
}

export interface Order {
  id: string
  /** Last change on the server: used to ignore stale live events and to merge a refetch */
  updatedAt?: string
  trackingToken?: string
  /** Where a guest may pay by UPI (this outlet's own, owner-confirmed ID), or null/absent when UPI is not available. Never a default. */
  payee?: { vpa: string; name: string } | null
  /** The server's answer to "may this guest still pay this order online?" (outlet offers it, order is open and unpaid) */
  onlinePayment?: { available: boolean }
  restaurantId: string
  /** Added by the guest app when the order is placed, so a saved order is never shown under another restaurant's menu */
  restaurantSlug?: string
  /** Added by the guest app: the table's QR key, so "Add more items" returns to a menu that can order for the table */
  tableKey?: string
  orderType?: OrderType
  tableNumber?: string | null
  customerName?: string | null
  customerPhone?: string | null
  /** Staff screens only, and never the kitchen's */
  customerEmail?: string | null
  /** When the guest confirmed a code, and how: 'EMAIL' confirms the address, not the mobile number */
  contactVerifiedAt?: Date | string | null
  contactChannel?: 'EMAIL' | null
  deliveryAddress?: string | null
  deliveryInstructions?: string | null
  deliveryFee?: number
  dispatchedAt?: Date | string | null
  deliveredAt?: Date | string | null
  dispatchedByStaffId?: string | null
  items: OrderItem[]
  totalAmount: number
  gstAmount: number
  serviceChargeAmount?: number
  /** The guest chose the optional service charge (it is never added by default) */
  serviceChargeIncluded?: boolean
  /** The rate the order was offered, as a percentage; staff orders carry it as serviceChargePercent */
  serviceChargeOffered?: number
  serviceChargePercent?: number | null
  /** The service charge can still be added or removed: the bill is unpaid, unnumbered and the order is open */
  serviceChargeChangeable?: boolean
  subtotal?: number
  paymentStatus: PaymentStatus
  paymentMethod?: PaymentMethod
  orderStatus: OrderStatus
  cancellationReason?: string
  cancelledAt?: Date | string
  cancelledByStaffId?: string
  refundAmount?: number
  refundReason?: string
  refundedAt?: Date | string
  refundedByStaffId?: string
  version?: number
  feedback?: OrderFeedback
  settledAt?: Date | string
  preparingAt?: Date | string | null
  readyAt?: Date | string | null
  completedAt?: Date | string | null
  createdAt: Date | string
}

// ── Menu Category (lightweight, used for nav) ─────────────────────────────────

export interface MenuCategory {
  id: string
  name: string
  sortOrder: number
}

// ── Multi-Tenant Onboarding Types ─────────────────────────────────────────────

export interface OnboardPayload {
  // Step 1: Brand & Super Owner
  brandName: string
  ownerFullName: string
  mobileNumber: string
  email: string
  password: string
  /** 6-digit code from api.auth.requestSignupOtp, when the platform requires email verification */
  emailOtp?: string

  // Step 2: Outlet Details
  outletName: string
  branchArea?: string
  slug: string
  upiVpa: string
  gstin?: string
  gstPercentage?: number

  // Step 3: Floor Batch Generator
  indoorTableCount: number
  outdoorTableCount: number

  // Step 4: Starter Menu Choice
  menuPreset: 'pune_cafe' | 'south_indian' | 'empty'

  // Step 5: Team & Roles
  teamMode: 'solo' | 'with_team'
  storeManager?: {
    name: string
    email: string
    password: string
  }
  kitchenPin?: string
}

export interface OnboardResponseData {
  organization: Organization
  superOwner: StaffUser
  outlet: Restaurant
  tables: Table[]
  menuItemsCount: number
  accessToken: string
}

// ── Lead Capture & Platform Admin Types ──────────────────────────────────────

export type LeadStatus = 'NEW' | 'CONTACTED' | 'SCHEDULED' | 'ONBOARDED'

export interface Lead {
  id: string
  name: string
  restaurantName: string
  phone: string
  city: string
  tableCount: string
  status: LeadStatus
  notes?: string | null
  createdAt: string
  updatedAt: string
}

export interface PlatformMetrics {
  totalOrganizations: number
  totalOutlets: number
  activeOutlets: number
  totalOrders: number
  systemGmv: number
  totalLeads: number
  newLeads: number
  systemHealth: {
    status: string
    database: string
    gateway: string
    uptimeSeconds: number
    timestamp: string
  }
}

export interface ProvisionPayload {
  brandName: string
  ownerFullName: string
  email: string
  mobileNumber: string
  password?: string
  outletName: string
  slug: string
  branchArea?: string
  upiVpa: string
  gstin?: string
  gstPercentage?: number
  indoorTableCount?: number
  outdoorTableCount?: number
  menuPreset?: 'pune_cafe' | 'south_indian' | 'blank'
  leadId?: string
  /** Platform administrators with "subscriptions.manage" only: exceed the trial plan's table limit, with a recorded reason */
  limitOverrideReason?: string
}

export interface ProvisionResult {
  success: boolean
  message: string
  organization: {
    id: string
    name: string
  }
  outlet: {
    id: string
    name: string
    slug: string
    branchArea?: string
    upiVpa: string
    phone?: string
  }
  ownerCredentials: {
    name: string
    email: string
    /** Absent when a "choose your password" link was emailed to the owner instead */
    temporaryPassword?: string
    welcomeLinkSent?: boolean
    loginUrl: string
  }
  batchTablesCreated: number
  menuItemsSeeded: number
  qrKitLink: string
}

export interface AdminOrganizationItem {
  id: string
  name: string
  createdAt: string
  owner: {
    id: string | null
    name: string
    email: string
    phone: string
  }
  outletsCount: number
  activeOutletsCount: number
  outlets: {
    id: string
    name: string
    slug: string
    branchArea?: string
    isActive: boolean
    upiVpa: string
  }[]
  totalGmv: number
  totalOrders: number
  status: 'ACTIVE' | 'INACTIVE'
  subscription?: {
    status: SubscriptionStatus
    planCode: string
    planName: string
    periodEnd: string
    cancelAtPeriodEnd: boolean
  } | null
}

export interface AdminOutletItem {
  id: string
  name: string
  slug: string
  branchArea: string
  phone: string
  email: string
  upiVpa: string
  gstPercentage: number
  isActive: boolean
  organizationId: string
  organizationName: string
  tablesCount: number
  activeOrdersCount: number
  isOnline: boolean
}

export interface DetailedSystemHealth {
  status: string
  database: {
    status: string
    latencyMs: number
    client: string
  }
  websocket: {
    connectedClients: number
    activeOutletRooms: string[]
  }
  server: {
    uptimeSeconds: number
    nodeVersion: string
    memoryRssMb: number
    memoryHeapUsedMb: number
    timestamp: string
  }
}

// ── Inventory & Recipes ───────────────────────────────────────────────────────

export type UnitOfMeasure = 'KG' | 'GRAM' | 'LITRE' | 'ML' | 'PIECE' | 'PACKET'

export type StockMovementType =
  | 'OPENING_STOCK'
  | 'RECEIVED'
  | 'MANUAL_ADJUSTMENT'
  | 'ORDER_CONSUMPTION'
  | 'ORDER_CANCELLATION_REVERSAL'
  | 'WASTAGE'

export interface Ingredient {
  id: string
  restaurantId: string
  name: string
  sku?: string | null
  unit: UnitOfMeasure
  currentStock: number
  minimumStock: number
  costPerUnit: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface StockMovement {
  id: string
  restaurantId: string
  ingredientId: string
  type: StockMovementType
  quantity: number
  balanceAfter: number
  reason: string
  referenceOrderId?: string | null
  actorStaffId?: string | null
  idempotencyKey: string
  createdAt: string
  ingredient?: Ingredient
  actor?: StaffUser
}

export interface RecipeIngredient {
  id: string
  recipeId: string
  ingredientId: string
  quantity: number
  unit: UnitOfMeasure
  ingredient?: Ingredient
}

export interface Recipe {
  id: string
  restaurantId: string
  menuItemId: string
  version: number
  isActive: boolean
  notes?: string | null
  ingredients: RecipeIngredient[]
  menuItem?: MenuItem
  createdAt: string
  updatedAt: string
}

export interface InventoryAlerts {
  outOfStock: Ingredient[]
  lowStock: Ingredient[]
  healthyCount: number
}

// ── SaaS Subscriptions & Billing ──────────────────────────────────────────────

export type SubscriptionStatus =
  | 'TRIAL'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'GRACE_PERIOD'
  | 'HALTED'
  | 'CANCELLED'
  | 'EXPIRED'

export type BillingInterval = 'MONTHLY' | 'YEARLY'

export type SubscriptionInvoiceStatus = 'DRAFT' | 'PAID' | 'FAILED' | 'REFUNDED'

export interface PlanPricing {
  basePrice: number
  taxPercentage: number
  taxAmount: number
  totalPayable: number
  currency: string
  billingInterval?: BillingInterval
  displaySummary?: string
  /** Set only while a coupon is in force: the plan's own price, before the discount */
  listPrice?: number
}

export interface SubscriptionPlan {
  id: string
  code: string
  name: string
  description?: string | null
  billingInterval: BillingInterval
  basePrice: number
  currency: string
  taxPercentage: number
  maxOutlets: number
  maxTablesPerOutlet: number
  maxStaffPerOutlet: number
  features: string[]
  pricing: PlanPricing
  razorpayPlanId?: string | null
  isActive?: boolean
}

export interface OrganizationSubscription {
  id: string
  organizationId: string
  planId: string
  status: SubscriptionStatus
  currentPeriodStart: string
  currentPeriodEnd: string
  trialEndsAt?: string | null
  gracePeriodEndsAt?: string | null
  razorpaySubscriptionId?: string | null
  cancelAtPeriodEnd: boolean
  plan: SubscriptionPlan
}

export interface SubscriptionInvoice {
  id: string
  organizationId: string
  subscriptionId: string
  invoiceNumber: string
  billingPeriodStart: string
  billingPeriodEnd: string
  baseAmount: number
  taxPercentage: number
  taxAmount: number
  totalAmount: number
  status: SubscriptionInvoiceStatus
  razorpayPaymentId?: string | null
  paidAt?: string | null
  invoicePdfUrl?: string | null
  /** Paise taken off the list price by a coupon (baseAmount is already the discounted, taxable value) */
  discountAmountPaise?: number
  couponCode?: string | null
  createdAt: string
}

export interface StaffMember {
  id: string
  name: string
  email: string
  phone?: string | null
  role: 'STORE_MANAGER' | 'CHEF' | 'STEWARD' | 'CASHIER'
  isActive: boolean
  hasKitchenPin: boolean
  lastLoginAt?: string | null
  createdAt: string
}

export interface AuditLogEntry {
  id: string
  entityType: string
  entityId: string
  action: string
  staffName?: string | null
  staffRole?: string | null
  reason?: string | null
  metadata?: Record<string, unknown> | null
  ip?: string | null
  userAgent?: string | null
  requestId?: string | null
  createdAt: string
}

export interface SalesReport {
  restaurantSlug: string
  range: { from: string; to: string; timezone: string }
  totals: {
    orders: number
    paidOrders: number
    pendingOrders: number
    grossSales: number
    refunds: number
    netSales: number
    subtotal: number
    gstCollected: number
    serviceCharge: number
    /** Delivery fees on paid bills (newer API only) */
    deliveryFees?: number
    /** GST given back through credit notes on part-refunded bills (newer API only, T-086) */
    gstRefunded?: number
    outstanding: number
    averageOrderValue: number
    avgKitchenMinutes: number
    avgWaitMinutes: number
  }
  cancelled: { orders: number; refunded: number }
  daily: { day: string; orders: number; sales: number }[]
  byPaymentMethod: { method: string; orders: number; sales: number }[]
  byOrderType: { type: string; orders: number; sales: number }[]
  hourly: { hour: number; orders: number }[]
  topItems: { name: string; quantity: number; revenue: number }[]
}

/** What this organisation may use right now: plan + platform switches + per-restaurant overrides, decided by the API. */
export interface FeatureEntitlement {
  allowed: boolean
  /** OK | PLAN | DISABLED | OVERRIDE_OFF | OVERRIDE_ON | NOT_AVAILABLE */
  reason: string
  /** false when nothing is built behind the feature (never sold) */
  available: boolean
  label: string
}
export interface Entitlements {
  organizationId: string
  plan: { id: string; code: string; name: string } | null
  status: string
  access: { blocked: boolean; reason: string | null }
  features: Record<string, FeatureEntitlement>
  /** -1 = unlimited */
  limits: { maxOutlets: number; maxTablesPerOutlet: number; maxStaffPerOutlet: number }
}

export interface SubscriptionDiscount {
  couponCode: string
  listPrice: number
  discountedPrice: number
  /** Discounted payments still to come; null = for as long as the subscription lasts */
  paymentsRemaining: number | null
}

/** A plan the owner has already paid for that starts later (end of the trial or of the current paid period). */
export interface PendingCheckout {
  checkoutId: string
  planCode: string | null
  planName: string | null
  startAt: string
  totalPaise: number
  couponCode: string | null
}

export interface SubscriptionDetailsResponse {
  subscription: OrganizationSubscription
  plan: SubscriptionPlan
  invoices: SubscriptionInvoice[]
  entitlements?: Entitlements
  discount?: SubscriptionDiscount | null
  pendingCheckout?: PendingCheckout | null
}

export interface CheckoutConfig {
  enabled: boolean
  /** Razorpay's public key id (never a secret) */
  keyId: string | null
  mode: 'test' | 'live' | null
}

export interface CheckoutQuote {
  plan: { id: string; code: string; name: string; billingInterval: BillingInterval }
  coupon: { code: string; description: string | null; discountType: 'PERCENT' | 'FLAT'; discountValue: number; duration: 'ONCE' | 'REPEATING' | 'FOREVER'; cycles: number | null } | null
  listBasePaise: number
  discountPaise: number
  basePaise: number
  taxPercentage: number
  taxPaise: number
  totalPaise: number
  isIntraState: boolean
  /** When the first payment is taken; null = right away */
  startAt: string | null
  chargedNow: boolean
}

export interface CheckoutSession {
  checkoutId: string
  keyId: string
  mode: 'test' | 'live'
  razorpaySubscriptionId: string
  name: string
  description: string
  amountPaise: number
  startAt: string | null
  couponCode: string | null
}

export interface CheckoutStatus {
  id: string
  status: 'CREATED' | 'AUTHENTICATED' | 'ACTIVATED' | 'FAILED' | 'CANCELLED' | 'SUPERSEDED'
  activated: boolean
  /** Paid for and waiting for its start date */
  scheduled: boolean
  startAt: string | null
  failureReason: string | null
}

export interface RazorpayPaymentResult {
  razorpay_payment_id: string
  razorpay_subscription_id: string
  razorpay_signature: string
}


// ── Restaurant's own Razorpay account (online payments) ─────────────────────────
export interface PaymentAccountStatus {
  /** Pangat itself has partner credentials and the platform switch is on */
  platformReady: boolean
  platformMode: 'test' | 'live'
  connected: boolean
  status: 'NOT_CONNECTED' | 'CONNECTED' | 'REVOKED' | 'ERROR'
  /** Masked, e.g. acc_…ab12 */
  accountId: string | null
  mode: 'test' | 'live' | null
  activationStatus: 'unknown' | 'created' | 'under_review' | 'needs_clarification' | 'activated' | 'suspended' | 'rejected' | null
  /** Money can be taken right now */
  usable: boolean
  /** Why not, in plain words */
  reason: string | null
  connectedAt: string | null
  lastError: string | null
  needsReconnect: boolean
}

export interface OnlinePaymentSession {
  /** Razorpay's PUBLIC key for this restaurant: safe for the browser */
  keyId: string
  razorpayOrderId: string
  amountPaise: number
  currency: 'INR'
  mode: 'test' | 'live'
  name: string
  description: string
  prefill: { name?: string; contact?: string }
}

export interface OnlinePaymentResult {
  paid: boolean
  pending: boolean
  orderPaymentStatus: string
  paymentStatus: string
  message?: string
}

export interface OnlinePaymentRow {
  id: string
  orderId: string
  outletName: string
  status: 'CREATED' | 'CAPTURED' | 'FAILED' | 'NEEDS_REFUND' | 'REFUNDED' | 'PARTIALLY_REFUNDED'
  method: string | null
  amountPaise: number
  refundedPaise: number
  mode: string
  failureReason: string | null
  createdAt: string
  verifiedAt: string | null
}

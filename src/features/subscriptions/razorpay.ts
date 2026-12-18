// Loads Razorpay's payment window on demand (only when an owner actually pays) and opens it for a subscription.
import type { RazorpayPaymentResult } from '@/types/domain'

interface RazorpayOptions {
  key: string
  /** Pangat's own subscription billing */
  subscription_id?: string
  /** A guest paying a restaurant's order */
  order_id?: string
  amount?: number
  currency?: string
  name: string
  description: string
  prefill?: { name?: string; email?: string; contact?: string }
  theme?: { color?: string }
  handler: (r: Record<string, string>) => void
  modal?: { ondismiss?: () => void; confirm_close?: boolean }
}
interface RazorpayInstance {
  open: () => void
  on: (event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void) => void
}
declare global {
  interface Window {
    Razorpay?: new (o: RazorpayOptions) => RazorpayInstance
  }
}

const SRC = 'https://checkout.razorpay.com/v1/checkout.js'
let loading: Promise<void> | null = null

export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SRC
    s.async = true
    s.onload = () => (window.Razorpay ? resolve() : reject(new Error('The payment window did not start.')))
    s.onerror = () => {
      loading = null
      reject(new Error('Could not reach the payment provider. Check your connection and try again.'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** What Checkout hands back after a guest pays an order. */
export interface RazorpayOrderResult {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

/**
 * Opens the window. Resolves with Razorpay's values when the person pays; rejects only if they close it.
 * A failed attempt (wrong OTP, declined card) leaves the window open so they can try another way: it is reported through onFailure.
 */
async function open(o: Omit<RazorpayOptions, 'handler' | 'modal'>, onFailure?: (message: string) => void): Promise<Record<string, string>> {
  await loadRazorpay()
  return new Promise<Record<string, string>>((resolve, reject) => {
    const rz = new window.Razorpay!({
      ...o,
      theme: o.theme ?? { color: '#10b981' },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error('dismissed')), confirm_close: true },
    })
    rz.on('payment.failed', (r) => onFailure?.(r?.error?.description || 'That payment did not go through. You have not been charged.'))
    rz.open()
  })
}

/** Pangat's own subscription billing (an owner paying for a plan). */
export async function payWithRazorpay(o: Omit<RazorpayOptions, 'handler' | 'modal'>, onFailure?: (message: string) => void): Promise<RazorpayPaymentResult> {
  return (await open(o, onFailure)) as unknown as RazorpayPaymentResult
}

/** A guest paying a restaurant's order. `key` is the restaurant's PUBLIC token from the API, never a secret. */
export async function payOrderWithRazorpay(o: Omit<RazorpayOptions, 'handler' | 'modal' | 'subscription_id'> & { order_id: string }, onFailure?: (message: string) => void): Promise<RazorpayOrderResult> {
  return (await open(o, onFailure)) as unknown as RazorpayOrderResult
}

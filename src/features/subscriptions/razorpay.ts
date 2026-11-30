// Loads Razorpay's payment window on demand (only when an owner actually pays) and opens it for a subscription.
import type { RazorpayPaymentResult } from '@/types/domain'

interface RazorpayOptions {
  key: string
  subscription_id: string
  name: string
  description: string
  prefill?: { name?: string; email?: string; contact?: string }
  theme?: { color?: string }
  handler: (r: RazorpayPaymentResult) => void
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

/**
 * Opens the window. Resolves with Razorpay's three values when the owner pays; rejects only if they close it.
 * A failed attempt (wrong OTP, declined card) leaves the window open so they can try another way: it is reported through onFailure.
 */
export async function payWithRazorpay(o: Omit<RazorpayOptions, 'handler' | 'modal'>, onFailure?: (message: string) => void): Promise<RazorpayPaymentResult> {
  await loadRazorpay()
  return new Promise<RazorpayPaymentResult>((resolve, reject) => {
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

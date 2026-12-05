// Plain-language wording for connecting a restaurant's own Razorpay account. Pure (no React), so it can be unit-tested.

const REASONS: Record<string, string> = {
  invalid_state: "That connection link has expired or was already used. Please press Connect again.",
  denied: "You chose not to give Pangat access, so nothing was connected.",
  rejected: "Razorpay could not approve this account for payments. Contact Razorpay support, or try another account.",
  missing_code: "Razorpay did not send back what we needed. Please try again.",
  token_exchange_failed: "Razorpay did not complete the connection. Please try again in a minute.",
  account_in_use: "That Razorpay account is already connected to another Pangat account. Use a different Razorpay account, or disconnect it there first.",
  unavailable: "Online payments are not available right now. Please try again later.",
}

export const connectErrorText = (reason?: string | null): string => REASONS[String(reason ?? "")] ?? "We could not connect Razorpay. Please try again."

type Activation = "unknown" | "created" | "under_review" | "needs_clarification" | "activated" | "suspended" | "rejected" | null | undefined

/** What Razorpay's own verification of the business is up to, as a short label and a tone. */
export function activationLabel(a: Activation): { label: string; tone: "good" | "warn" | "bad" | "muted" } {
  switch (a) {
    case "activated": return { label: "Approved by Razorpay", tone: "good" }
    case "under_review": return { label: "Razorpay is reviewing your business", tone: "warn" }
    case "needs_clarification": return { label: "Razorpay needs more information", tone: "warn" }
    case "created": return { label: "Setup with Razorpay not finished", tone: "warn" }
    case "suspended": return { label: "Suspended by Razorpay", tone: "bad" }
    case "rejected": return { label: "Not approved by Razorpay", tone: "bad" }
    default: return { label: "Connected", tone: "good" }
  }
}

/** The steps shown before connecting, so an owner knows what will happen on Razorpay's pages. */
export const CONNECT_STEPS = [
  "You go to Razorpay's own page. Sign in with your Razorpay account, or create one there.",
  "A new Razorpay account asks for your business details and KYC (PAN, bank account, ID). Razorpay checks them; Pangat never sees your documents.",
  "You approve Pangat to take payments for you, and come straight back here.",
  "Guests pay by UPI, card or netbanking and the money settles to your bank account by Razorpay.",
] as const

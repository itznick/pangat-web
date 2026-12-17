/**
 * Where people reach the Pangat team (T-034). One place for the number, set at build time on Netlify:
 *   VITE_SUPPORT_WHATSAPP = the support WhatsApp number (10-digit Indian mobile, or with country code)
 *   VITE_SUPPORT_EMAIL    = the support / feedback address
 * With no number configured, "Help" falls back to email instead of opening a chat with a placeholder number.
 */
const digits = String(import.meta.env.VITE_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "")

export const SUPPORT_WHATSAPP_NUMBER: string | null =
  digits.length === 10 ? `91${digits}` : digits.length >= 11 && digits.length <= 15 ? digits : null

export const SUPPORT_EMAIL: string = String(import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || "hello@pangat.app"

export function supportEmailLink(subject: string, body?: string): string {
  const q = new URLSearchParams({ subject, ...(body ? { body } : {}) }).toString().replace(/\+/g, "%20")
  return `mailto:${SUPPORT_EMAIL}?${q}`
}

/** A chat with the support team, or an email to it when no WhatsApp number is configured. */
export function supportLink(message: string): string {
  return SUPPORT_WHATSAPP_NUMBER
    ? `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
    : supportEmailLink("Pangat support", message)
}

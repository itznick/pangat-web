/**
 * What this phone remembers about a guest who confirmed their code: the server's signed proof, so a second round needs no new code.
 * One per restaurant (the server accepts it only there), until it expires. Storage can be blocked or hold anything: never throws.
 */
export interface GuestPass {
  token: string
  expiresAt: string
  phone: string
  email: string
}

/** A code that was sent and not yet used. Kept so a phone that reloads the page while the guest reads the email comes back to the code. */
export interface SentCode {
  phone: string
  email: string
  sentAt: number
}

/** The server's code lives 10 minutes; ask for a new one a little earlier than that. */
const CODE_LIFE_MS = 9 * 60_000

const read = <T,>(store: () => Storage, key: string): T | null => {
  try {
    const v = JSON.parse(store().getItem(key) || 'null')
    return v && typeof v === 'object' ? (v as T) : null
  } catch {
    return null
  }
}
const write = (store: () => Storage, key: string, value: unknown) => {
  try {
    if (value === null) store().removeItem(key)
    else store().setItem(key, JSON.stringify(value))
  } catch {
    /* storage blocked: the guest confirms again next time */
  }
}
const local = () => localStorage
const session = () => sessionStorage
const passKey = (slug: string) => `pangat_guest_pass:${slug.toLowerCase()}`
const codeKey = (slug: string) => `pangat_guest_code:${slug.toLowerCase()}`

export function loadPass(slug: string, now = Date.now()): GuestPass | null {
  const p = read<GuestPass>(local, passKey(slug))
  return p && typeof p.token === 'string' && typeof p.phone === 'string' && typeof p.email === 'string' && Date.parse(p.expiresAt) > now ? p : null
}
export const savePass = (slug: string, pass: GuestPass) => write(local, passKey(slug), pass)
export const clearPass = (slug: string) => write(local, passKey(slug), null)

export function loadSentCode(slug: string, now = Date.now()): SentCode | null {
  const c = read<SentCode>(session, codeKey(slug))
  return c && typeof c.email === 'string' && typeof c.phone === 'string' && now - c.sentAt >= 0 && now - c.sentAt < CODE_LIFE_MS ? c : null
}
export const saveSentCode = (slug: string, sent: SentCode | null) => write(session, codeKey(slug), sent)

/** A pasted "+91 98765 43210" or "098765 43210" keeps its 10-digit number instead of being cut short. */
export function mobileDigits(raw: string): string {
  let d = raw.replace(/\D/g, '')
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2)
  if (d.length > 10 && d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}
export const isIndianMobile = (d: string) => /^[6-9]\d{9}$/.test(d)

/** "9876543210" -> "••••••3210": enough to recognise your own number, nothing for the person next to you. */
export const maskMobile = (phone: string) => `••••••${phone.slice(-4)}`

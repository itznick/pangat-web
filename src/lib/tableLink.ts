/**
 * The address in a table's QR code. `key` is the secret part: the server takes a guest's order for a table only with it, so changing the
 * number in the address does nothing. Without a table this is the plain menu (takeaway).
 */
export function guestMenuPath(slug: string, table?: string | null, key?: string | null): string {
  const base = `/r/${encodeURIComponent(slug)}/t/`
  if (!table) return `${base}takeaway`
  return `${base}${encodeURIComponent(table)}${key ? `?k=${encodeURIComponent(key)}` : ''}`
}

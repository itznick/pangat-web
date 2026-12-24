/**
 * Stable idempotency keys for money-moving requests.
 *
 * A key is generated once per logical action and REUSED for every retry of that same action (double-click, timeout then retry,
 * flaky network), so the server can return the original result instead of creating a duplicate. It changes only when the payload
 * changes (a different action) or after the action succeeded (`releaseKey`). The server independently enforces this: the same key
 * with a different payload is rejected.
 *
 * With `persist` the key also survives a page reload: a guest whose order got through but whose answer was lost often reloads and
 * orders again, and must get the first order back. Only a digest of the payload is stored, never the guest's details.
 */
const held = new Map<string, { fingerprint: string; key: string }>()

const STORE = 'pangat_pending_keys'
/** Long enough for "it failed, let me try again"; after that the same dishes are a new round, not a retry. */
const KEEP_MS = 30 * 60_000
type Pending = Record<string, { digest: string; key: string; at: number }>

function readPending(): Pending {
  try {
    const all: Pending = JSON.parse(localStorage.getItem(STORE) || '{}')
    return Object.fromEntries(Object.entries(all).filter(([, v]) => Date.now() - v.at < KEEP_MS && v.at <= Date.now()))
  } catch {
    return {}
  }
}

function writePending(p: Pending) {
  try {
    if (Object.keys(p).length > 0) localStorage.setItem(STORE, JSON.stringify(p))
    else localStorage.removeItem(STORE)
  } catch {
    /* storage blocked: the in-memory key still covers this page */
  }
}

/** Short one-way digest (two 32-bit FNV-style rounds): tells payloads apart; the server checks the real request. */
function digestOf(text: string): string {
  let a = 0x811c9dc5
  let b = 0x1b873593
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619)
    b = Math.imul(b ^ text.charCodeAt(i), 2654435761)
    b ^= b >>> 15
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`
}

const rand = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

export function keyFor(scope: string, payload: unknown, opts: { persist?: boolean } = {}): string {
  const fingerprint = JSON.stringify(payload)
  const cur = held.get(scope)
  if (cur && cur.fingerprint === fingerprint) return cur.key
  const pending = opts.persist ? readPending() : {}
  const digest = opts.persist ? digestOf(fingerprint) : ''
  const saved = pending[scope]
  const key = saved && saved.digest === digest ? saved.key : `${scope.split(':')[0]}-${rand()}`
  held.set(scope, { fingerprint, key })
  if (opts.persist) writePending({ ...pending, [scope]: { digest, key, at: Date.now() } })
  return key
}

/** Call after the server confirmed success so the next action gets a fresh key. */
export function releaseKey(scope: string): void {
  held.delete(scope)
  const pending = readPending()
  if (pending[scope]) {
    delete pending[scope]
    writePending(pending)
  }
}

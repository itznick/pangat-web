/**
 * Does this refused request speak for the session that is signed in NOW?
 * Changing a password swaps the token. A poll sent a moment earlier with the old token then comes back 401, and that late answer
 * must not sign the person out of the new session.
 */
export function refusedCurrentSession(authorization: unknown, currentToken: string | null): boolean {
  return Boolean(currentToken) && authorization === `Bearer ${currentToken}`
}

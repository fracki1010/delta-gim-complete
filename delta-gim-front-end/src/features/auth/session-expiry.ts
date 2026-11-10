/**
 * Marks a session that just expired so whichever redirect wins — the router
 * listener or a route guard — can send the actor to the login page with the
 * explanation flag. The flag is cleared once the login page consumes it.
 */
let pending = false;

/** Record that the local session just expired. */
export function markSessionExpired(): void {
  pending = true;
}

/** True while the expired-session explanation has not been consumed yet. */
export function hasSessionExpired(): boolean {
  return pending;
}

/** Clear the explanation after the login page has shown it. */
export function clearSessionExpired(): void {
  pending = false;
}

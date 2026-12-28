/** Renewed while the worker is alive, so its work is picked up soon after it stops. */
export const LEASE_SECONDS = 60;

/** The work was deleted, or another worker took over. */
export class LostClaimError extends Error {}

/** Keeps renewing a lease until the returned function is called. */
export function keepLease(renew: (until: Date) => Promise<void>) {
  const timer = setInterval(() => {
    // If this fails, the next write finds out whether the lease was lost.
    renew(new Date(Date.now() + LEASE_SECONDS * 1000)).catch(() => {});
  }, (LEASE_SECONDS * 1000) / 3);
  return () => clearInterval(timer);
}

/** Names and codes only: database errors can carry document text. */
export function describeError(error: unknown) {
  const e = error as { name?: string; code?: string; cause?: { code?: string } };
  return [e.name, e.cause?.code ?? e.code].filter(Boolean).join(" ");
}

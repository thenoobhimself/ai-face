/**
 * Exponential backoff with ±20% jitter: min * 2^attempt, capped at max.
 * Jitter spreads reconnects when many clients drop at once (server restart).
 */
export function backoffDelay(
  attempt: number,
  minMs: number,
  maxMs: number,
  random: () => number = Math.random,
): number {
  const base = Math.min(maxMs, minMs * 2 ** Math.max(0, attempt))
  const jitter = 1 + (random() * 0.4 - 0.2)
  return Math.round(Math.min(maxMs, base * jitter))
}

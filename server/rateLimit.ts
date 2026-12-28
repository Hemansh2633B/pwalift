import type { DatabaseSync } from 'node:sqlite'
import { RATE_LIMITS, type RateLimitedAction } from './config'

/**
 * Device-based sliding-window rate limiting.
 *
 * Pure core (evaluateWindow) is unit-tested; the DB-backed store (RateLimitStore)
 * persists hits across restarts. Limits are per device id + action type, and the
 * active configuration is advertised via /api/bootstrap for transparency.
 */

export interface WindowDecision {
  allowed: boolean
  /** Seconds until the next attempt is allowed (for Retry-After). */
  retryAfterSec: number
  remaining: number
  limit: number
}

/** Pure sliding-window evaluation over existing hit timestamps. */
export function evaluateWindow(
  nowMs: number,
  hitTimestampsMs: number[],
  windowMs: number,
  limit: number,
): WindowDecision {
  const windowStart = nowMs - windowMs
  const recent = hitTimestampsMs.filter((t) => t > windowStart && t <= nowMs)
  const used = recent.length
  if (used >= limit) {
    const oldestRelevant = Math.min(...recent)
    const waitMs = Math.max(1, oldestRelevant + windowMs - nowMs)
    return {
      allowed: false,
      retryAfterSec: Math.ceil(waitMs / 1000),
      remaining: 0,
      limit,
    }
  }
  return { allowed: true, retryAfterSec: 0, remaining: limit - used - 1, limit }
}

export interface RateLimitHitRow {
  at_ms: number
}

/** DB-backed sliding-window limiter. `now` injectable for tests. */
export class RateLimitStore {
  constructor(
    private readonly db: Pick<DatabaseSync, 'prepare'>,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Registers one hit and decides whether the action is allowed. */
  consume(deviceId: string, action: RateLimitedAction): WindowDecision {
    const limit = RATE_LIMITS[action]
    const windowMs = RATE_LIMITS.windowMs
    const nowMs = this.now()
    const rows = this.db
      .prepare('SELECT at_ms FROM rate_limit_hits WHERE device_id = ? AND action = ? AND at_ms > ? ORDER BY at_ms ASC')
      .all(deviceId, action, nowMs - windowMs) as unknown as RateLimitHitRow[]
    const decision = evaluateWindow(
      nowMs,
      rows.map((r) => r.at_ms),
      windowMs,
      limit,
    )
    if (decision.allowed) {
      this.db
        .prepare('INSERT INTO rate_limit_hits (device_id, action, at_ms) VALUES (?, ?, ?)')
        .run(deviceId, action, nowMs)
      this.purge(deviceId, action, nowMs - windowMs * 2)
    }
    return decision
  }

  private purge(deviceId: string, action: string, olderThanMs: number): void {
    this.db
      .prepare('DELETE FROM rate_limit_hits WHERE device_id = ? AND action = ? AND at_ms < ?')
      .run(deviceId, action, olderThanMs)
  }
}

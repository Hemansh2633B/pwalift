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
  // No upper bound: same-millisecond bursts are stored with monotonically
  // bumped (slightly "future") timestamps and MUST still count toward the
  // limit — counting them away would let a burst exceed the cap (BUG-012).
  const recent = hitTimestampsMs.filter((t) => t > windowStart)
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

/**
 * DB-backed sliding-window limiter. `now` injectable for tests.
 *
 * SECURITY hardening (BUG-012):
 * - admission is transactional (BEGIN IMMEDIATE) so concurrent admissions
 *   serialize — interleaved requests can never over-admit past the limit;
 * - a global sweep (at most once per window) purges rows abandoned by
 *   device-id rotation, so the table can no longer grow without bound.
 */
export class RateLimitStore {
  private lastGlobalSweepMs = Number.NEGATIVE_INFINITY

  constructor(
    private readonly db: Pick<DatabaseSync, 'prepare' | 'exec'>,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Registers one hit and decides whether the action is allowed. */
  consume(deviceId: string, action: RateLimitedAction): WindowDecision {
    const limit = RATE_LIMITS[action]
    const windowMs = RATE_LIMITS.windowMs
    const nowMs = this.now()
    this.sweepGlobally(nowMs, windowMs)
    this.db.exec('BEGIN IMMEDIATE')
    let decision: WindowDecision
    try {
      const rows = this.db
        .prepare('SELECT at_ms FROM rate_limit_hits WHERE device_id = ? AND action = ? AND at_ms > ? ORDER BY at_ms ASC')
        .all(deviceId, action, nowMs - windowMs) as unknown as RateLimitHitRow[]
      decision = evaluateWindow(
        nowMs,
        rows.map((r) => r.at_ms),
        windowMs,
        limit,
      )
      if (decision.allowed) {
        // Monotonic per (device, action): two requests within the same
        // millisecond used to collide on the table's primary key and surface
        // as 500s (BUG-012, found by the concurrency audit test). Timestamps
        // stay inside the window, so the sliding math is unaffected.
        const maxAtMs = (rows.length > 0 ? rows[rows.length - 1].at_ms : Number.NEGATIVE_INFINITY)
        const atMs = Math.max(nowMs, Number.isFinite(maxAtMs) ? maxAtMs + 1 : nowMs)
        this.db
          .prepare('INSERT INTO rate_limit_hits (device_id, action, at_ms) VALUES (?, ?, ?)')
          .run(deviceId, action, atMs)
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
    if (decision.allowed) this.purge(deviceId, action, nowMs - windowMs * 2)
    return decision
  }

  /** Removes this device's stale rows (bounded, runs on every allowed hit). */
  private purge(deviceId: string, action: string, olderThanMs: number): void {
    this.db
      .prepare('DELETE FROM rate_limit_hits WHERE device_id = ? AND action = ? AND at_ms < ?')
      .run(deviceId, action, olderThanMs)
  }

  /**
   * Purges rows from devices that never came back (id rotation abuse used to
   * grow the table forever). Runs at most once per window to keep the cost
   * amortized across requests.
   */
  private sweepGlobally(nowMs: number, windowMs: number): void {
    if (nowMs - this.lastGlobalSweepMs < windowMs) return
    this.lastGlobalSweepMs = nowMs
    this.db.prepare('DELETE FROM rate_limit_hits WHERE at_ms < ?').run(nowMs - windowMs * 2)
  }
}

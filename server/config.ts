import path from 'node:path'

/**
 * Server configuration. Everything is environment-driven; no secrets are
 * required for the demo deployment and none are ever hardcoded.
 */
export interface ServerConfig {
  port: number
  dbPath: string
  /** Pending ledger entries settle after this delay (demo processor). */
  settleTtlMs: number
  /** Allow POST /api/demo/reset (demo deployments). Disable for semi-public deploys. */
  allowDemoReset: boolean
  /** Optional CORS origin when the API is served separately from the SPA. */
  corsOrigin: string | null
  distDir: string | null
  /**
   * Bearer token gating the admin visibility endpoint. Optional — when unset,
   * GET /api/admin/* returns 403 admin_disabled. Read from env only; never
   * hardcoded and never shipped to the client.
   */
  adminToken: string | null
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: intEnv('PORT', 8787),
    dbPath: env.DB_PATH ?? 'data/pawlift.db',
    settleTtlMs: intEnv('SETTLE_TTL_MS', 2500),
    allowDemoReset: env.ALLOW_DEMO_RESET !== 'false',
    corsOrigin: env.CORS_ORIGIN ?? null,
    distDir: env.DIST_DIR === '' ? null : (env.DIST_DIR ?? path.resolve(process.cwd(), 'dist')),
    adminToken: env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 16 ? env.ADMIN_TOKEN : null,
  }
}

/** Public abuse-control limits. Advertised via /api/bootstrap for transparency. */
export const RATE_LIMITS = {
  /** Sliding-window size for all limits. */
  windowMs: 10 * 60 * 1000,
  'owner-boost': 10,
  'sponsor-share': 10,
  'score-event': 30,
  'campaign-featured': 10,
  'animal-write': 15,
  'share-card': 20,
  'demo-reset': 3,
  /** Failed admin-token attempts (BUG-011): brute-force ceiling. Correct tokens never consume. */
  'admin-auth': 20,
} as const

export type RateLimitedAction = Exclude<keyof typeof RATE_LIMITS, 'windowMs'>

export const BOOST_AMOUNTS_USD = [2, 5, 10] as const
export const SPONSOR_SHARE_USD = 5

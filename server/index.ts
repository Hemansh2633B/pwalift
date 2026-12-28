import { loadServerConfig } from './config'
import { createApp } from './app'

/**
 * Pawlift API server entrypoint.
 *
 * - Development: `npm run server:dev` (vite proxies /api → this process).
 * - Production: serves the built SPA from dist/ on the same origin (single
 *   economical service — see docs/DEPLOYMENT.md) with a production CSP.
 */
function main(): void {
  const cfg = loadServerConfig()
  const { app, db } = createApp({
    dbPath: cfg.dbPath,
    distDir: cfg.distDir,
    settleTtlMs: cfg.settleTtlMs,
    allowDemoReset: cfg.allowDemoReset,
    corsOrigin: cfg.corsOrigin,
  })

  app.listen(cfg.port, () => {
    console.log(`[pawlift] API + SPA listening on http://0.0.0.0:${cfg.port} (db: ${cfg.dbPath})`)
  })

  const shutdown = (): void => {
    console.log('[pawlift] shutting down')
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main()

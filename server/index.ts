import { loadServerConfig } from './config'
import { createApp, syncModelMetadataFromManifest } from './app'
import { logger } from './logger'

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

  syncModelMetadataFromManifest(db)

  app.listen(cfg.port, () => {
    logger.info('pawlift api + spa listening', { port: cfg.port, db: cfg.dbPath })
  })

  const shutdown = (): void => {
    logger.info('pawlift shutting down')
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main()

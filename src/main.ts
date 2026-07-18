import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createApp } from './api/http/app.js'
import { startServer } from './api/http/server.js'
import { config } from './config.js'
import { registerGracefulShutdown } from './infrastructure/lifecycle/gracefulShutdown.js'
import { createHttpLogger } from './infrastructure/logger/httpLogger.js'
import { pinoLogger } from './infrastructure/logger/pinoLogger.js'
import {
  connect,
  disconnect,
  ping,
  pool,
} from './infrastructure/persistence/database.js'
import { runMigrations } from './infrastructure/persistence/migrations/migrationRunner.js'

const currentDir = fileURLToPath(new URL('.', import.meta.url))

const corsOrigin = config.corsOrigins.includes('*')
  ? true
  : config.corsOrigins.length > 0
    ? config.corsOrigins
    : false

if (config.nodeEnv === 'production' && config.corsOrigins.length === 0) {
  pinoLogger.warn(
    'CORS_ORIGINS is empty in production — browser requests will be refused until an allowlist is configured',
  )
}

const bootstrap = async (): Promise<void> => {
  await connect()
  pinoLogger.info('Read-model database connected')

  await runMigrations(pool, resolve(currentDir, '../migrations'), pinoLogger)
  pinoLogger.info('Migrations complete')

  // TODO: wire aggregates, repositories, event store, projections and sagas
  // here, then pass the application services into createApp.

  const app = createApp({
    logger: pinoLogger,
    corsOrigin,
    trustProxy: config.trustProxy,
    httpLogger: createHttpLogger(),
    healthIndicators: [{ name: 'postgres', check: ping }],
    ...(config.rateLimitMax > 0
      ? {
          rateLimit: {
            windowMs: config.rateLimitWindowMs,
            max: config.rateLimitMax,
          },
        }
      : {}),
  })

  const server = startServer(app, pinoLogger)

  registerGracefulShutdown({
    server,
    logger: pinoLogger,
    closables: [{ name: 'postgres', close: disconnect }],
  })
}

bootstrap().catch((err) => {
  pinoLogger.error('Fatal error during bootstrap', { err })
  process.exit(1)
})

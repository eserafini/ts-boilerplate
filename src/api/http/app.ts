import cors, { type CorsOptions } from 'cors'
import express, { type RequestHandler } from 'express'
import helmet from 'helmet'

import type { Logger } from '../../domain/shared/index.js'
import { createErrorMiddleware } from './middlewares/error.js'
import {
  createRateLimiter,
  type RateLimitOptions,
} from './middlewares/rateLimit.js'
import { requestIdMiddleware } from './middlewares/requestId.js'
import {
  createHealthRouter,
  type HealthIndicator,
} from './routes/healthRouter.js'

type AppDeps = {
  logger: Logger
  /**
   * Allowed CORS origins, forwarded to the `cors` middleware (`true` reflects
   * the request origin, `false`/omitted disables cross-origin requests, or pass
   * an explicit allowlist). Secure by default: no cross-origin access.
   */
  corsOrigin?: CorsOptions['origin']
  /**
   * Express `trust proxy` setting. Set behind a load balancer / ingress so
   * `req.ip`, `req.protocol` and rate limiting see the real client. Accepts a
   * boolean, hop count, or subnet string (see Express docs).
   */
  trustProxy?: boolean | number | string
  /** Per-request logging middleware (e.g. `pino-http`), mounted early. */
  httpLogger?: RequestHandler
  /** Rate-limit settings; omit to disable the limiter. */
  rateLimit?: RateLimitOptions
  healthIndicators?: HealthIndicator[]
}

export const createApp = (deps: AppDeps): express.Application => {
  const app = express()

  if (deps.trustProxy !== undefined) {
    app.set('trust proxy', deps.trustProxy)
  }

  // Correlation id first, then request logging (reuses that id), then security
  // headers and CORS, before any body parsing or routing.
  app.use(requestIdMiddleware())
  if (deps.httpLogger) {
    app.use(deps.httpLogger)
  }
  app.use(helmet())
  app.use(cors({ origin: deps.corsOrigin ?? false }))
  app.use(express.json())

  // Health probes stay above the rate limiter so uptime checks are never
  // throttled.
  app.use(createHealthRouter(deps.healthIndicators))

  if (deps.rateLimit) {
    app.use(createRateLimiter(deps.rateLimit))
  }

  // Mount feature routers here, each receiving its dependencies via injection.
  // Keep the error middleware last so it catches everything above it.
  app.use(createErrorMiddleware(deps.logger))

  return app
}

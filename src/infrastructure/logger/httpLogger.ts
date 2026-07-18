import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

import type { RequestHandler } from 'express'
import { type Options, pinoHttp } from 'pino-http'

import { REQUEST_ID_HEADER } from '../../domain/shared/index.js'
import { pinoInstance } from './pinoLogger.js'

/**
 * Resolves the correlation id for a request log. The `requestId` middleware runs
 * first and has already validated/stamped `x-request-id`, so this simply reuses
 * it; the `randomUUID` fallback only covers a request that somehow bypassed the
 * middleware (keeping app logs and the response header on the same id).
 */
export const reuseOrCreateRequestId = (
  header: string | string[] | undefined,
): string =>
  typeof header === 'string' && header.length > 0 ? header : randomUUID()

const isHealthProbe = (req: IncomingMessage): boolean =>
  req.url?.startsWith('/health') ?? false

const options: Options = {
  logger: pinoInstance,
  genReqId: (req) => reuseOrCreateRequestId(req.headers[REQUEST_ID_HEADER]),
  // Server faults are actionable (error); client faults expected (warn).
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) {
      return 'error'
    }
    if (res.statusCode >= 400) {
      return 'warn'
    }
    return 'info'
  },
  // Health probes are high-frequency and low-signal; keep them out of the logs.
  autoLogging: { ignore: isHealthProbe },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie'],
    remove: true,
  },
}

/**
 * Per-request logging middleware built on `pino-http`. Emits one structured
 * log line per request/response, correlated by `x-request-id`, sharing the same
 * pino instance/transport as the rest of the app. Mount it right after the
 * `requestId` middleware so the ids line up.
 */
export const createHttpLogger = (): RequestHandler =>
  pinoHttp(options) as unknown as RequestHandler

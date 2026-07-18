import pino from 'pino'

import { config } from '../../config.js'
import type { Logger } from '../../domain/shared/index.js'

const isDev = config.nodeEnv === 'development'

/**
 * Raw pino instance. Exported so the HTTP request logger (`pino-http`) can share
 * the exact same configuration/transport; application code should depend on the
 * `Logger` port (`pinoLogger`) instead.
 */
export const pinoInstance = pino({
  level: isDev ? 'debug' : 'info',
  ...(isDev
    ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
    : {}),
})

export const pinoLogger: Logger = {
  info: (msg, context) => pinoInstance.info(context ?? {}, msg),
  warn: (msg, context) => pinoInstance.warn(context ?? {}, msg),
  error: (msg, context) => pinoInstance.error(context ?? {}, msg),
  debug: (msg, context) => pinoInstance.debug(context ?? {}, msg),
}

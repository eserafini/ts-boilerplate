import type { Server } from 'node:http'

import type { Application } from 'express'

import { config } from '../../config.js'
import type { Logger } from '../../domain/shared/index.js'

export const startServer = (app: Application, logger: Logger): Server => {
  return app.listen(config.port, () => {
    logger.info('Server started', { port: config.port })
  })
}

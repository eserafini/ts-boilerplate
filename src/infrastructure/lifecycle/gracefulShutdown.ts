import type { Server } from 'node:http'

import type { Logger } from '../../domain/shared/index.js'

export type Closable = { name: string; close: () => Promise<void> }

const DEFAULT_SIGNALS: NodeJS.Signals[] = ['SIGTERM', 'SIGINT']
const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_STEP_TIMEOUT_MS = 3_000
const DEFAULT_FORCE_CLOSE_DELAY_MS = 1_000

const closeServer = (
  server: Server,
  forceCloseDelayMs: number,
): Promise<void> =>
  new Promise((resolve, reject) => {
    server.closeIdleConnections()
    const force = setTimeout(() => {
      server.closeAllConnections()
    }, forceCloseDelayMs)
    force.unref()
    server.close((err) => {
      clearTimeout(force)
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
  })

const runStep = async (
  logger: Logger,
  name: string,
  timeoutMs: number,
  step: () => Promise<void>,
): Promise<void> => {
  const startedAt = Date.now()
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
    timer.unref()
  })

  try {
    const outcome = await Promise.race([
      step().then(() => 'done' as const),
      timeout,
    ])
    if (outcome === 'timeout') {
      logger.warn('Shutdown step timed out', { step: name, timeoutMs })
    } else {
      logger.info('Shutdown step complete', {
        step: name,
        durationMs: Date.now() - startedAt,
      })
    }
  } catch (err) {
    logger.error('Shutdown step failed', { step: name, err })
  } finally {
    clearTimeout(timer)
  }
}

export const registerGracefulShutdown = (params: {
  server: Server
  logger: Logger
  closables?: Closable[]
  signals?: NodeJS.Signals[]
  timeoutMs?: number
  stepTimeoutMs?: number
  forceCloseDelayMs?: number
  onExit?: (code: number) => void
}): { shutdown: (reason: string) => Promise<void> } => {
  const {
    server,
    logger,
    closables = [],
    signals = DEFAULT_SIGNALS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    stepTimeoutMs = DEFAULT_STEP_TIMEOUT_MS,
    forceCloseDelayMs = DEFAULT_FORCE_CLOSE_DELAY_MS,
    onExit = (code) => process.exit(code),
  } = params

  let shuttingDown = false

  const shutdown = async (reason: string): Promise<void> => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    logger.info('Graceful shutdown started', { reason })

    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit', { timeoutMs })
      onExit(1)
    }, timeoutMs)
    forceExit.unref()

    await runStep(logger, 'http-server', stepTimeoutMs, () =>
      closeServer(server, forceCloseDelayMs),
    )
    for (const closable of closables) {
      await runStep(logger, closable.name, stepTimeoutMs, closable.close)
    }

    clearTimeout(forceExit)
    logger.info('Graceful shutdown complete')
    onExit(0)
  }

  for (const signal of signals) {
    process.once(signal, () => {
      void shutdown(signal)
    })
  }

  return { shutdown }
}

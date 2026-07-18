import type { Server } from 'node:http'

import { type Mocked } from 'vitest'

import type { Logger } from '../../domain/shared/index.js'
import { type Closable, registerGracefulShutdown } from './gracefulShutdown.js'

const makeLogger = (): Mocked<Logger> => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
})

const fakeServer = (closeImpl: (cb: (err?: Error) => void) => void): Server =>
  ({
    close: closeImpl,
    closeIdleConnections: vi.fn(),
    closeAllConnections: vi.fn(),
  }) as unknown as Server

const okServer = (): Server => fakeServer((cb) => cb())

describe('registerGracefulShutdown', () => {
  it('closes the server, then the closables, then exits 0', async () => {
    const order: string[] = []
    const server = fakeServer((cb) => {
      order.push('server')
      cb()
    })
    const closables: Closable[] = [
      {
        name: 'postgres',
        close: async () => {
          order.push('postgres')
        },
      },
      {
        name: 'eventstore',
        close: async () => {
          order.push('eventstore')
        },
      },
    ]
    const onExit = vi.fn()

    const { shutdown } = registerGracefulShutdown({
      server,
      logger: makeLogger(),
      closables,
      signals: [],
      onExit,
    })

    await shutdown('SIGTERM')

    expect(order).toEqual(['server', 'postgres', 'eventstore'])
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledWith(0)
  })

  it('is idempotent across concurrent triggers', async () => {
    const close = vi.fn((cb: (err?: Error) => void) => cb())
    const onExit = vi.fn()

    const { shutdown } = registerGracefulShutdown({
      server: fakeServer(close),
      logger: makeLogger(),
      signals: [],
      onExit,
    })

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')])

    expect(close).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledWith(0)
  })

  it('logs but tolerates a server that fails to close, still exiting 0', async () => {
    const onExit = vi.fn()
    const logger = makeLogger()

    const { shutdown } = registerGracefulShutdown({
      server: fakeServer((cb) => cb(new Error('close failed'))),
      logger,
      signals: [],
      onExit,
    })

    await shutdown('SIGTERM')

    expect(logger.error).toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledWith(0)
  })

  it('logs but tolerates a closable that fails to release, still exiting 0', async () => {
    const onExit = vi.fn()
    const logger = makeLogger()

    const { shutdown } = registerGracefulShutdown({
      server: okServer(),
      logger,
      closables: [
        {
          name: 'postgres',
          close: async () => {
            throw new Error('drain failed')
          },
        },
      ],
      signals: [],
      onExit,
    })

    await shutdown('SIGTERM')

    expect(logger.error).toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledWith(0)
  })

  it('times out a hung step and continues to exit 0', async () => {
    const onExit = vi.fn()
    const logger = makeLogger()

    const { shutdown } = registerGracefulShutdown({
      server: okServer(),
      logger,
      closables: [{ name: 'redis', close: () => new Promise<void>(() => {}) }],
      signals: [],
      stepTimeoutMs: 20,
      timeoutMs: 5_000,
      onExit,
    })

    await shutdown('SIGTERM')

    expect(logger.warn).toHaveBeenCalledWith(
      'Shutdown step timed out',
      expect.objectContaining({ step: 'redis' }),
    )
    expect(onExit).toHaveBeenCalledWith(0)
  })
})

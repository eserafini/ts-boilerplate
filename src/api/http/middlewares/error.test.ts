import type { NextFunction, Request, Response } from 'express'
import { type Mocked } from 'vitest'
import { z } from 'zod'

import {
  DomainError,
  EntityAlreadyExistsError,
  EntityNotFoundError,
  type Logger,
} from '../../../domain/shared/index.js'
import { BadRequestError, InternalServerError } from '../errors.js'
import { createErrorMiddleware } from './error.js'
import { REQUEST_ID_HEADER } from './requestId.js'

type ErrorBody = {
  status: number
  error: string
  message: string
  details?: unknown
}

const makeLogger = (): Mocked<Logger> => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
})

const invoke = (err: unknown, logger: Logger = makeLogger()) => {
  const json = vi.fn()
  const status = vi.fn().mockReturnValue({ json })
  const res = { status } as unknown as Response
  const req = {
    method: 'GET',
    path: '/resource',
    header: (name: string) =>
      name.toLowerCase() === REQUEST_ID_HEADER ? 'req-1' : undefined,
  } as unknown as Request
  const next = vi.fn() as unknown as NextFunction

  createErrorMiddleware(logger)(err, req, res, next)

  return {
    status: status.mock.calls[0]?.[0] as number | undefined,
    body: json.mock.calls[0]?.[0] as ErrorBody | undefined,
    logger,
  }
}

describe('createErrorMiddleware', () => {
  it('maps a ZodError to 400 with issue details', () => {
    const parsed = z.object({ n: z.number() }).safeParse({ n: 'not-a-number' })
    if (parsed.success) {
      throw new Error('expected parsing to fail')
    }

    const { status, body } = invoke(parsed.error)

    expect(status).toBe(400)
    expect(body?.error).toBe('BadRequestError')
    expect(body?.message).toBe('Validation failed')
    expect(body?.details).toBeDefined()
  })

  it('maps an HttpError to its own status and name', () => {
    const { status, body } = invoke(new BadRequestError('bad input'))

    expect(status).toBe(400)
    expect(body?.error).toBe('BadRequestError')
    expect(body?.message).toBe('bad input')
  })

  it('maps EntityNotFoundError to 404', () => {
    const { status, body } = invoke(new EntityNotFoundError('missing'))

    expect(status).toBe(404)
    expect(body?.error).toBe('EntityNotFoundError')
  })

  it('maps EntityAlreadyExistsError to 409', () => {
    const { status, body } = invoke(new EntityAlreadyExistsError('dup'))

    expect(status).toBe(409)
    expect(body?.error).toBe('EntityAlreadyExistsError')
  })

  it('maps a generic DomainError to 422', () => {
    const { status, body } = invoke(new DomainError('invariant broken'))

    expect(status).toBe(422)
    expect(body?.error).toBe('DomainError')
    expect(body?.message).toBe('invariant broken')
  })

  it('surfaces a DomainError code and details', () => {
    const { status, body } = invoke(
      new DomainError('invalid input', {
        code: 'invalid_input',
        details: { field: 'email' },
      }),
    )

    expect(status).toBe(422)
    expect(body?.code).toBe('invalid_input')
    expect(body?.details).toEqual({ field: 'email' })
  })

  it('logs 4xx client errors at warn, not error', () => {
    const { logger } = invoke(new BadRequestError('bad input'))

    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('includes the request id in the log context', () => {
    const { logger } = invoke(new Error('boom'))

    expect(logger.error).toHaveBeenCalledWith(
      'Unhandled error during request',
      expect.objectContaining({ requestId: 'req-1' }),
    )
  })

  it('maps an unknown error to 500 and logs it', () => {
    const { status, body, logger } = invoke(new Error('boom'))

    expect(status).toBe(500)
    expect(body?.message).toBe('Internal server error')
    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  it('logs 5xx HttpErrors', () => {
    const { status, logger } = invoke(new InternalServerError('down'))

    expect(status).toBe(500)
    expect(logger.error).toHaveBeenCalledTimes(1)
  })
})

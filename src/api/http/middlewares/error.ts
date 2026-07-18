import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'

import {
  DomainError,
  EntityAlreadyExistsError,
  EntityNotFoundError,
  type Logger,
} from '../../../domain/shared/index.js'
import { HttpError } from '../errors.js'
import { REQUEST_ID_HEADER } from './requestId.js'

type ErrorBody = {
  status: number
  error: string
  message: string
  code?: string
  details?: unknown
}

const toBody = (err: unknown): ErrorBody => {
  if (err instanceof ZodError) {
    return {
      status: 400,
      error: 'BadRequestError',
      message: 'Validation failed',
      code: 'invalid_request_payload',
      details: err.issues,
    }
  }

  if (err instanceof HttpError) {
    return { status: err.status, error: err.name, message: err.message }
  }

  if (err instanceof EntityNotFoundError) {
    return domainBody(404, err)
  }

  if (err instanceof EntityAlreadyExistsError) {
    return domainBody(409, err)
  }

  if (err instanceof DomainError) {
    return domainBody(422, err)
  }

  return {
    status: 500,
    error: 'InternalServerError',
    message: 'Internal server error',
  }
}

const domainBody = (status: number, err: DomainError): ErrorBody => ({
  status,
  error: err.name,
  message: err.message,
  ...(err.code !== undefined ? { code: err.code } : {}),
  ...(err.details !== undefined ? { details: err.details } : {}),
})

export const createErrorMiddleware = (logger: Logger): ErrorRequestHandler => {
  return (err, req, res, _next) => {
    const body = toBody(err)
    const requestId = req.header(REQUEST_ID_HEADER)
    const context = { err, requestId, method: req.method, path: req.path }

    if (body.status >= 500) {
      logger.error('Unhandled error during request', context)
    } else {
      logger.warn('Request failed', context)
    }

    res.status(body.status).json(body)
  }
}

import { randomUUID } from 'node:crypto'

import type { RequestHandler } from 'express'

import { REQUEST_ID_HEADER } from '../../../domain/shared/index.js'

export { REQUEST_ID_HEADER }

const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/

export const requestIdMiddleware = (): RequestHandler => {
  return (req, res, next) => {
    const incoming = req.header(REQUEST_ID_HEADER)
    const requestId =
      typeof incoming === 'string' && VALID_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID()

    req.headers[REQUEST_ID_HEADER] = requestId
    res.setHeader(REQUEST_ID_HEADER, requestId)
    next()
  }
}

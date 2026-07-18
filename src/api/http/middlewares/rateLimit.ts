import type { RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'

export type RateLimitOptions = {
  /** Rolling window length in milliseconds. */
  windowMs: number
  /** Max requests allowed per client (IP) within the window. */
  max: number
}

/**
 * Fixed-window rate limiter keyed by client IP. Emits `RateLimit-*` headers
 * (IETF draft) and a structured 429 body matching the error middleware shape.
 *
 * The default store is in-process, so each instance counts independently —
 * fine for a single node or a starting point; back it with a shared store
 * (e.g. `rate-limit-redis`) when running multiple replicas. Requires
 * `trust proxy` to be set correctly so the real client IP is used.
 */
export const createRateLimiter = (options: RateLimitOptions): RequestHandler =>
  rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      status: 429,
      error: 'TooManyRequestsError',
      message: 'Too many requests, please try again later.',
    },
  })

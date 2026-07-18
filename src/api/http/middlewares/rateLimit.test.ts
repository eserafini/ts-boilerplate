import { createRateLimiter } from './rateLimit.js'

describe('createRateLimiter', () => {
  it('builds a mountable middleware from the given options', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 10 })

    expect(typeof limiter).toBe('function')
    // express-rate-limit exposes a `resetKey` method on its handler.
    expect(typeof (limiter as unknown as { resetKey?: unknown }).resetKey).toBe(
      'function',
    )
  })
})

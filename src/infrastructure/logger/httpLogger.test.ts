import { createHttpLogger, reuseOrCreateRequestId } from './httpLogger.js'

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('reuseOrCreateRequestId', () => {
  it('reuses an existing string id', () => {
    expect(reuseOrCreateRequestId('trace-1')).toBe('trace-1')
  })

  it('mints a UUID when the header is missing', () => {
    expect(reuseOrCreateRequestId(undefined)).toMatch(UUID_V4)
  })

  it('mints a UUID when the header is empty or an array', () => {
    expect(reuseOrCreateRequestId('')).toMatch(UUID_V4)
    expect(reuseOrCreateRequestId(['a', 'b'])).toMatch(UUID_V4)
  })
})

describe('createHttpLogger', () => {
  it('builds a mountable middleware', () => {
    const middleware = createHttpLogger()

    expect(typeof middleware).toBe('function')
  })
})

import { parseConfig } from './config.js'

const prodEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://user:pass@db.internal:5432/app',
  EVENT_STORE_CONNECTION_STRING: 'esdb://es.internal:2113?tls=true',
}

describe('parseConfig', () => {
  it('applies defaults for optional values', () => {
    const config = parseConfig({
      DATABASE_URL: 'postgres://localhost:5432/app',
      EVENT_STORE_CONNECTION_STRING: 'esdb://localhost:2113?tls=false',
    })

    expect(config.nodeEnv).toBe('development')
    expect(config.port).toBe(3000)
  })

  it('coerces the port and reads the env bag', () => {
    const config = parseConfig({
      ...prodEnv,
      PORT: '8080',
    })

    expect(config.port).toBe(8080)
    expect(config.nodeEnv).toBe('production')
  })

  it('throws when a required variable is missing', () => {
    expect(() => parseConfig({})).toThrow(/Invalid configuration/)
  })

  it('allows localhost and disabled TLS outside production', () => {
    expect(() =>
      parseConfig({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://localhost:5432/app',
        EVENT_STORE_CONNECTION_STRING: 'esdb://localhost:2113?tls=false',
      }),
    ).not.toThrow()
  })

  it('rejects a localhost database url in production', () => {
    expect(() =>
      parseConfig({
        ...prodEnv,
        DATABASE_URL: 'postgres://localhost:5432/app',
      }),
    ).toThrow(/databaseUrl.*localhost/s)
  })

  it('rejects a localhost event store in production', () => {
    expect(() =>
      parseConfig({
        ...prodEnv,
        EVENT_STORE_CONNECTION_STRING: 'esdb://127.0.0.1:2113?tls=true',
      }),
    ).toThrow(/eventStoreConnectionString.*localhost/s)
  })

  it('rejects a non-TLS event store in production', () => {
    expect(() =>
      parseConfig({
        ...prodEnv,
        EVENT_STORE_CONNECTION_STRING: 'esdb://es.internal:2113?tls=false',
      }),
    ).toThrow(/eventStoreConnectionString.*TLS/s)
  })

  it('accepts a fully production-safe configuration', () => {
    expect(() => parseConfig(prodEnv)).not.toThrow()
  })

  it('defaults corsOrigins to an empty list', () => {
    expect(parseConfig(prodEnv).corsOrigins).toEqual([])
  })

  it('parses a comma-separated corsOrigins list, trimming blanks', () => {
    const config = parseConfig({
      ...prodEnv,
      CORS_ORIGINS: 'https://a.com, https://b.com , ,',
    })

    expect(config.corsOrigins).toEqual(['https://a.com', 'https://b.com'])
  })

  it('defaults trustProxy to false', () => {
    expect(parseConfig(prodEnv).trustProxy).toBe(false)
  })

  it('parses trustProxy booleans, hop counts and presets', () => {
    expect(parseConfig({ ...prodEnv, TRUST_PROXY: 'true' }).trustProxy).toBe(
      true,
    )
    expect(parseConfig({ ...prodEnv, TRUST_PROXY: 'false' }).trustProxy).toBe(
      false,
    )
    expect(parseConfig({ ...prodEnv, TRUST_PROXY: '2' }).trustProxy).toBe(2)
    expect(
      parseConfig({ ...prodEnv, TRUST_PROXY: 'loopback' }).trustProxy,
    ).toBe('loopback')
  })

  it('defaults the rate limit window and max', () => {
    const config = parseConfig(prodEnv)

    expect(config.rateLimitWindowMs).toBe(900_000)
    expect(config.rateLimitMax).toBe(100)
  })

  it('coerces rate limit overrides, allowing 0 to disable', () => {
    const config = parseConfig({
      ...prodEnv,
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '0',
    })

    expect(config.rateLimitWindowMs).toBe(60_000)
    expect(config.rateLimitMax).toBe(0)
  })
})

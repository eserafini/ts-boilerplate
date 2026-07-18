import { z } from 'zod'

const LOCAL_HOST = /localhost|127\.0\.0\.1/i
const TLS_DISABLED = /tls=false/i

const parseTrustProxy = (
  raw: string | undefined,
): boolean | number | string => {
  const trimmed = raw?.trim() ?? ''
  if (trimmed === '' || trimmed.toLowerCase() === 'false') {
    return false
  }
  if (trimmed.toLowerCase() === 'true') {
    return true
  }
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed)
  }
  return trimmed
}

const schema = z
  .object({
    nodeEnv: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    port: z.coerce.number().int().positive().default(3000),
    databaseUrl: z.string().min(1),
    eventStoreConnectionString: z.string().min(1),
    corsOrigins: z
      .string()
      .default('')
      .transform((raw) =>
        raw
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    trustProxy: z
      .union([z.boolean(), z.number().int().min(0), z.string()])
      .default(false),
    // Rate limiting. `rateLimitMax` of 0 disables the limiter entirely.
    rateLimitWindowMs: z.coerce.number().int().positive().default(900_000),
    rateLimitMax: z.coerce.number().int().min(0).default(100),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.nodeEnv !== 'production') {
      return
    }
    if (LOCAL_HOST.test(cfg.databaseUrl)) {
      ctx.addIssue({
        code: 'custom',
        path: ['databaseUrl'],
        message: 'must not point to localhost in production',
      })
    }
    if (LOCAL_HOST.test(cfg.eventStoreConnectionString)) {
      ctx.addIssue({
        code: 'custom',
        path: ['eventStoreConnectionString'],
        message: 'must not point to localhost in production',
      })
    }
    if (TLS_DISABLED.test(cfg.eventStoreConnectionString)) {
      ctx.addIssue({
        code: 'custom',
        path: ['eventStoreConnectionString'],
        message: 'must use TLS in production (remove tls=false)',
      })
    }
  })

export type Config = z.infer<typeof schema>

const readEnv = (env: NodeJS.ProcessEnv) => ({
  nodeEnv: env['NODE_ENV'],
  port: env['PORT'],
  databaseUrl: env['DATABASE_URL'],
  eventStoreConnectionString: env['EVENT_STORE_CONNECTION_STRING'],
  corsOrigins: env['CORS_ORIGINS'],
  trustProxy: parseTrustProxy(env['TRUST_PROXY']),
  rateLimitWindowMs: env['RATE_LIMIT_WINDOW_MS'],
  rateLimitMax: env['RATE_LIMIT_MAX'],
})

export const parseConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const result = schema.safeParse(readEnv(env))
  if (!result.success) {
    const details = result.error.issues
      .map(
        (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
      )
      .join('\n')
    throw new Error(
      `Invalid configuration:\n${details}\n\nSee .env.example for the expected variables.`,
    )
  }
  return result.data
}

export const config = parseConfig()

import { Router } from 'express'

export type HealthIndicator = {
  name: string
  check: () => Promise<void>
}

export type CheckResult =
  | { name: string; status: 'up' }
  | { name: string; status: 'down'; error: string }

export type HealthReport = {
  status: 'ok' | 'unavailable'
  checks: CheckResult[]
}

const runIndicator = async (
  indicator: HealthIndicator,
): Promise<CheckResult> => {
  try {
    await indicator.check()
    return { name: indicator.name, status: 'up' }
  } catch (err) {
    return {
      name: indicator.name,
      status: 'down',
      error: err instanceof Error ? err.message : 'Unknown error',
    }
  }
}

export const runHealthChecks = async (
  indicators: HealthIndicator[],
): Promise<HealthReport> => {
  const checks = await Promise.all(indicators.map(runIndicator))
  const healthy = checks.every((check) => check.status === 'up')
  return { status: healthy ? 'ok' : 'unavailable', checks }
}

export const createHealthRouter = (
  indicators: HealthIndicator[] = [],
): Router => {
  const router = Router()

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  router.get('/health/ready', async (_req, res) => {
    const report = await runHealthChecks(indicators)
    res.status(report.status === 'ok' ? 200 : 503).json(report)
  })

  return router
}

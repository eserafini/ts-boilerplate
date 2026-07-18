import { type HealthIndicator, runHealthChecks } from './healthRouter.js'

const up = (name: string): HealthIndicator => ({
  name,
  check: async () => {},
})

const down = (name: string, message: string): HealthIndicator => ({
  name,
  check: async () => {
    throw new Error(message)
  },
})

describe('runHealthChecks', () => {
  it('reports ok with no indicators', async () => {
    expect(await runHealthChecks([])).toEqual({ status: 'ok', checks: [] })
  })

  it('reports ok when every indicator is up', async () => {
    const report = await runHealthChecks([up('postgres'), up('eventstore')])

    expect(report.status).toBe('ok')
    expect(report.checks).toEqual([
      { name: 'postgres', status: 'up' },
      { name: 'eventstore', status: 'up' },
    ])
  })

  it('reports unavailable and captures the failing dependency', async () => {
    const report = await runHealthChecks([
      up('postgres'),
      down('eventstore', 'connection refused'),
    ])

    expect(report.status).toBe('unavailable')
    expect(report.checks).toContainEqual({
      name: 'eventstore',
      status: 'down',
      error: 'connection refused',
    })
  })

  it('falls back to a generic message for non-Error throws', async () => {
    const report = await runHealthChecks([
      { name: 'weird', check: async () => Promise.reject('nope') },
    ])

    expect(report.checks[0]).toEqual({
      name: 'weird',
      status: 'down',
      error: 'Unknown error',
    })
  })
})

import type { Event } from '../../../domain/event.js'
import type { ReadModelDb } from '../readModel.js'
import type { EventEnvelope } from '../subscription/subscription.js'
import { InvoiceProjection } from './invoiceProjection.js'

type Call = { text: string; values: readonly unknown[] }

const makeReadModel = (): ReadModelDb & { calls: Call[] } => {
  const calls: Call[] = []
  return {
    calls,
    async query(text, values = []) {
      calls.push({ text, values })
      return { rows: [] }
    },
  }
}

const envelope = (event: Event): EventEnvelope => ({
  id: event.metadata.eventId,
  position: { commit: 0n, prepare: 0n },
  event,
})

const issued = (id: string, amountCents: number): Event => ({
  type: 'InvoiceIssued',
  data: { id, amountCents },
  kind: 'Event',
  metadata: {
    eventId: `evt-issued-${id}`,
    eventType: 'InvoiceIssued',
    aggregateId: id,
    aggregateType: 'Invoice',
    version: 'v1',
    occurredAt: new Date(),
  },
})

const paid = (id: string): Event => ({
  type: 'InvoicePaid',
  data: { paidAt: '2026-01-01T00:00:00.000Z' },
  kind: 'Event',
  metadata: {
    eventId: `evt-paid-${id}`,
    eventType: 'InvoicePaid',
    aggregateId: id,
    aggregateType: 'Invoice',
    version: 'v1',
    occurredAt: new Date(),
  },
})

describe('InvoiceProjection', () => {
  it('is interested only in Invoice events', () => {
    const projection = new InvoiceProjection(makeReadModel())
    expect(projection.interestedIn).toEqual({ prefixes: ['Invoice'] })
  })

  it('inserts an idempotent row for InvoiceIssued', async () => {
    const db = makeReadModel()
    await new InvoiceProjection(db).project(envelope(issued('inv-1', 1500)))

    expect(db.calls).toHaveLength(1)
    expect(db.calls[0]?.text).toContain('INSERT INTO invoices_read_model')
    expect(db.calls[0]?.text).toContain('ON CONFLICT (id) DO NOTHING')
    expect(db.calls[0]?.values).toEqual(['inv-1', 1500])
  })

  it('re-projecting the same InvoiceIssued issues the same idempotent write', async () => {
    const db = makeReadModel()
    const projection = new InvoiceProjection(db)
    const env = envelope(issued('inv-1', 1500))

    await projection.project(env)
    await projection.project(env)

    expect(db.calls).toHaveLength(2)
    expect(db.calls[0]).toEqual(db.calls[1])
  })

  it('marks the row paid for InvoicePaid', async () => {
    const db = makeReadModel()
    await new InvoiceProjection(db).project(envelope(paid('inv-1')))

    expect(db.calls[0]?.text).toContain('SET paid = true')
    expect(db.calls[0]?.values).toEqual(['inv-1', '2026-01-01T00:00:00.000Z'])
  })

  it('ignores events it does not project', async () => {
    const db = makeReadModel()
    await new InvoiceProjection(db).project(
      envelope({
        type: 'SomethingElse',
        data: {},
        kind: 'Event',
        metadata: {
          eventId: 'evt-x',
          eventType: 'SomethingElse',
          aggregateId: 'x',
          aggregateType: 'Other',
          version: 'v1',
          occurredAt: new Date(),
        },
      }),
    )

    expect(db.calls).toHaveLength(0)
  })
})

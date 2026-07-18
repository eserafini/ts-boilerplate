import type { EventMetadata } from './event.js'
import { EventUpcasterChain, type StoredEvent } from './eventUpcasting.js'
import { DomainError } from './shared/index.js'

const makeStored = (
  type: string,
  version: string,
  data: Record<string, unknown> = {},
): StoredEvent => ({
  type,
  data,
  metadata: {
    eventId: 'evt-1',
    eventType: type,
    aggregateId: 'agg-1',
    aggregateType: 'Agg',
    version,
    occurredAt: new Date(),
  } satisfies EventMetadata,
})

describe('EventUpcasterChain', () => {
  it('returns the event untouched when no upcaster matches', () => {
    const chain = new EventUpcasterChain()
    const event = makeStored('InvoiceIssued', 'v1', { amount: 10 })

    expect(chain.upcast(event)).toBe(event)
  })

  it('walks a multi-step chain to the terminal version', () => {
    const chain = new EventUpcasterChain()
    chain.registerStep<{ amount: number }, { amountCents: number }>(
      'InvoiceIssued',
      'v1',
      'v2',
      ({ amount }) => ({ amountCents: amount * 100 }),
    )
    chain.registerStep<{ amountCents: number }, { cents: number }>(
      'InvoiceIssued',
      'v2',
      'v3',
      ({ amountCents }) => ({ cents: amountCents }),
    )

    const result = chain.upcast(
      makeStored('InvoiceIssued', 'v1', { amount: 5 }),
    )

    expect(result.metadata.version).toBe('v3')
    expect(result.data).toEqual({ cents: 500 })
  })

  it('rejects a second upcaster for the same version', () => {
    const chain = new EventUpcasterChain()
    chain.registerStep('E', 'v1', 'v2', (d) => d)

    expect(() => chain.register('E', 'v1', (e) => e)).toThrow(DomainError)
  })

  it('rejects a step whose from and to are equal', () => {
    const chain = new EventUpcasterChain()

    expect(() => chain.registerStep('E', 'v1', 'v1', (d) => d)).toThrow(
      DomainError,
    )
  })

  it('detects a cycle in the chain', () => {
    const chain = new EventUpcasterChain()
    chain.register('E', 'v1', (e) => ({
      ...e,
      metadata: { ...e.metadata, version: 'v2' },
    }))
    chain.register('E', 'v2', (e) => ({
      ...e,
      metadata: { ...e.metadata, version: 'v1' },
    }))

    expect(() => chain.upcast(makeStored('E', 'v1'))).toThrow(/Cycle detected/)
  })
})

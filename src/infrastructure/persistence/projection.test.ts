import { type Mocked } from 'vitest'

import type {
  EventFilter,
  SubscriptionStart,
} from '../../application/subscription.js'
import type { Event } from '../../domain/event.js'
import { DomainError, type Logger } from '../../domain/shared/index.js'
import { type Projection, ProjectionManager } from './projection.js'
import type {
  EventEnvelope,
  Subscription,
} from './subscription/subscription.js'

const makeLogger = (): Mocked<Logger> => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
})

const makeEnvelope = (type: string, id = `evt-${type}`): EventEnvelope => ({
  id,
  position: { commit: 0n, prepare: 0n },
  event: {
    type,
    data: {},
    kind: 'Event',
    metadata: {
      eventId: id,
      eventType: type,
      aggregateId: 'agg-1',
      aggregateType: 'Agg',
      version: 'v1',
      occurredAt: new Date(),
    },
  } satisfies Event,
})

class FakeSubscription implements Subscription {
  readonly interestedIn: EventFilter = { prefixes: [] }
  readonly acked: string[] = []
  readonly nacked: { id: string; action: string }[] = []

  constructor(
    readonly name: string,
    private readonly events: EventEnvelope[],
  ) {}

  async *[Symbol.asyncIterator](): AsyncIterator<EventEnvelope> {
    for (const event of this.events) {
      yield event
    }
  }

  async ack(event: EventEnvelope): Promise<void> {
    this.acked.push(event.id)
  }

  async nack(event: EventEnvelope, action: 'retry' | 'park'): Promise<void> {
    this.nacked.push({ id: event.id, action })
  }
}

const waitFor = async (predicate: () => boolean): Promise<void> => {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > 1000) {
      throw new Error('waitFor timed out')
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

const makeProjection = (
  project: (event: EventEnvelope) => Promise<void>,
): Projection => ({
  name: 'TestProjection',
  interestedIn: { prefixes: ['Order'] },
  project,
})

describe('ProjectionManager', () => {
  it('subscribes each projection from the start of history', () => {
    const startFroms: SubscriptionStart[] = []
    const factory = (
      name: string,
      _interestedIn: EventFilter,
      startFrom: SubscriptionStart,
    ): Subscription => {
      startFroms.push(startFrom)
      return new FakeSubscription(name, [])
    }

    new ProjectionManager(factory, makeLogger()).register(
      makeProjection(vi.fn()),
    )

    expect(startFroms).toEqual(['start'])
  })

  it('projects each event in order then acks it', async () => {
    const sub = new FakeSubscription('TestProjection', [
      makeEnvelope('OrderPlaced', 'e1'),
      makeEnvelope('OrderPaid', 'e2'),
    ])
    const seen: string[] = []

    new ProjectionManager(() => sub, makeLogger())
      .register(
        makeProjection(async (envelope) => {
          seen.push(envelope.id)
        }),
      )
      .start()

    await waitFor(() => sub.acked.length === 2)
    expect(seen).toEqual(['e1', 'e2'])
    expect(sub.acked).toEqual(['e1', 'e2'])
  })

  it('nacks for retry when a projection fails', async () => {
    const sub = new FakeSubscription('TestProjection', [
      makeEnvelope('OrderPlaced'),
    ])

    new ProjectionManager(() => sub, makeLogger())
      .register(makeProjection(() => Promise.reject(new Error('write failed'))))
      .start()

    await waitFor(() => sub.nacked.length === 1)
    expect(sub.nacked[0]?.action).toBe('retry')
    expect(sub.acked).toEqual([])
  })

  it('parks a DomainError instead of retrying it', async () => {
    const sub = new FakeSubscription('TestProjection', [
      makeEnvelope('OrderPlaced'),
    ])

    new ProjectionManager(() => sub, makeLogger())
      .register(
        makeProjection(() =>
          Promise.reject(new DomainError('unprojectable event')),
        ),
      )
      .start()

    await waitFor(() => sub.nacked.length === 1)
    expect(sub.nacked[0]?.action).toBe('park')
    expect(sub.acked).toEqual([])
  })
})

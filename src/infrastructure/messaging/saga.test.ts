import { type Mocked } from 'vitest'

import type { Saga } from '../../application/saga.js'
import type {
  EventFilter,
  SubscriptionStart,
} from '../../application/subscription.js'
import type { Event } from '../../domain/event.js'
import { DomainError, type Logger } from '../../domain/shared/index.js'
import type {
  EventEnvelope,
  Subscription,
} from '../persistence/subscription/subscription.js'
import { SagaManager } from './saga.js'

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
  readonly nacked: { id: string; action: string; reason: string }[] = []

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

  async nack(
    event: EventEnvelope,
    action: 'retry' | 'park',
    reason: string,
  ): Promise<void> {
    this.nacked.push({ id: event.id, action, reason })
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

const makeSaga = (
  handle: (event: Event) => Promise<void>,
  interestedIn: EventFilter = { prefixes: ['Order'] },
): Saga => ({ name: 'TestSaga', interestedIn, handle })

describe('SagaManager', () => {
  it('subscribes each saga from the end of the stream', () => {
    const startFroms: SubscriptionStart[] = []
    const factory = (
      name: string,
      _interestedIn: EventFilter,
      startFrom: SubscriptionStart,
    ): Subscription => {
      startFroms.push(startFrom)
      return new FakeSubscription(name, [])
    }

    new SagaManager(factory, makeLogger()).register(makeSaga(vi.fn()))

    expect(startFroms).toEqual(['end'])
  })

  it('handles each event then acks it', async () => {
    const sub = new FakeSubscription('TestSaga', [
      makeEnvelope('OrderPlaced', 'e1'),
      makeEnvelope('OrderPaid', 'e2'),
    ])
    const handle = vi.fn().mockResolvedValue(undefined)

    new SagaManager(() => sub, makeLogger()).register(makeSaga(handle)).start()

    await waitFor(() => sub.acked.length === 2)
    expect(handle).toHaveBeenCalledTimes(2)
    expect(sub.acked).toEqual(['e1', 'e2'])
    expect(sub.nacked).toEqual([])
  })

  it('parks a DomainError instead of retrying it', async () => {
    const sub = new FakeSubscription('TestSaga', [makeEnvelope('OrderPlaced')])
    const handle = vi
      .fn()
      .mockRejectedValue(new DomainError('already processed'))

    new SagaManager(() => sub, makeLogger()).register(makeSaga(handle)).start()

    await waitFor(() => sub.nacked.length === 1)
    expect(sub.nacked[0]?.action).toBe('park')
    expect(sub.acked).toEqual([])
  })

  it('retries an unexpected error', async () => {
    const sub = new FakeSubscription('TestSaga', [makeEnvelope('OrderPlaced')])
    const handle = vi.fn().mockRejectedValue(new Error('transient'))

    new SagaManager(() => sub, makeLogger()).register(makeSaga(handle)).start()

    await waitFor(() => sub.nacked.length === 1)
    expect(sub.nacked[0]?.action).toBe('retry')
  })
})

import type { Event } from '../../../domain/event.js'
import { InMemoryEventBus } from '../../messaging/eventbus/inMemoryEventBus.js'
import { inMemorySubscriptionFactory } from './inMemorySubscription.js'
import type { EventEnvelope } from './subscription.js'

const makeEvent = (type: string): Event => ({
  type,
  data: {},
  kind: 'Event',
  metadata: {
    eventId: `evt-${type}`,
    eventType: type,
    aggregateId: 'agg-1',
    aggregateType: 'Agg',
    version: 'v1',
    occurredAt: new Date(),
  },
})

const waitFor = async (predicate: () => boolean): Promise<void> => {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > 1000) {
      throw new Error('waitFor timed out')
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

const consume = (
  subscription: AsyncIterable<EventEnvelope>,
  into: EventEnvelope[],
): void => {
  void (async () => {
    for await (const envelope of subscription) {
      into.push(envelope)
    }
  })()
}

describe('InMemorySubscription', () => {
  it('delivers only events matching a prefix filter', async () => {
    const bus = new InMemoryEventBus()
    const subscription = inMemorySubscriptionFactory(bus)(
      'orders',
      { prefixes: ['Order'] },
      'start',
    )
    const received: EventEnvelope[] = []
    consume(subscription, received)

    await bus.publish(makeEvent('OrderPlaced'))
    await bus.publish(makeEvent('UserRegistered'))
    await bus.publish(makeEvent('OrderPaid'))

    await waitFor(() => received.length === 2)
    expect(received.map((e) => e.event.type)).toEqual([
      'OrderPlaced',
      'OrderPaid',
    ])
  })

  it('delivers events matching a regex filter with monotonic positions', async () => {
    const bus = new InMemoryEventBus()
    const subscription = inMemorySubscriptionFactory(bus)(
      'invoices',
      { regex: /^Invoice/ },
      'end',
    )
    const received: EventEnvelope[] = []
    consume(subscription, received)

    await bus.publish(makeEvent('InvoiceIssued'))
    await bus.publish(makeEvent('InvoicePaid'))

    await waitFor(() => received.length === 2)
    expect(received[0]?.position.commit).toBe(0n)
    expect(received[1]?.position.commit).toBe(1n)
  })
})

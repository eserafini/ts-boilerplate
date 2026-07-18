import type { Event } from '../../../domain/event.js'
import { InMemoryEventBus } from './inMemoryEventBus.js'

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

describe('InMemoryEventBus', () => {
  it('delivers a published event to its subscriber', async () => {
    const bus = new InMemoryEventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Created', handler)

    const event = makeEvent('Created')
    await bus.publish(event)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith(event)
  })

  it('dispatches every event in a published array', async () => {
    const bus = new InMemoryEventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Created', handler)

    await bus.publish([makeEvent('Created'), makeEvent('Created')])

    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('fans out to multiple handlers of the same type', async () => {
    const bus = new InMemoryEventBus()
    const first = vi.fn().mockResolvedValue(undefined)
    const second = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Created', first)
    bus.subscribe('Created', second)

    await bus.publish(makeEvent('Created'))

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('only notifies handlers for the matching event type', async () => {
    const bus = new InMemoryEventBus()
    const created = vi.fn().mockResolvedValue(undefined)
    const deleted = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Created', created)
    bus.subscribe('Deleted', deleted)

    await bus.publish(makeEvent('Created'))

    expect(created).toHaveBeenCalledTimes(1)
    expect(deleted).not.toHaveBeenCalled()
  })

  it('stops delivering after unsubscribe', async () => {
    const bus = new InMemoryEventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Created', handler)
    bus.unsubscribe('Created', handler)

    await bus.publish(makeEvent('Created'))

    expect(handler).not.toHaveBeenCalled()
  })

  it('is a no-op when no handler is registered', async () => {
    const bus = new InMemoryEventBus()

    await expect(bus.publish(makeEvent('Unknown'))).resolves.toBeUndefined()
  })

  it('delivers every event to a subscribeAll handler regardless of type', async () => {
    const bus = new InMemoryEventBus()
    const seen: string[] = []
    bus.subscribeAll(async (event) => {
      seen.push(event.type)
    })

    await bus.publish([makeEvent('Created'), makeEvent('Deleted')])

    expect(seen).toEqual(['Created', 'Deleted'])
  })
})

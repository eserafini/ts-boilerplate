import type { Event } from '../../domain/event.js'
import {
  InMemoryEventStore,
  parseEventData,
  StreamNotFoundError,
  StreamRevisionMismatchError,
} from './eventstore.js'

let counter = 0

const makeEvent = (type = 'Happened'): Event => {
  counter += 1
  return {
    type,
    data: { seq: counter },
    kind: 'Event',
    metadata: {
      eventId: `evt-${counter}`,
      eventType: type,
      aggregateId: 'agg-1',
      aggregateType: 'Agg',
      version: 'v1',
      occurredAt: new Date(),
    },
  }
}

const drain = async (stream: AsyncGenerator<Event>): Promise<Event[]> => {
  const events: Event[] = []
  for await (const event of stream) {
    events.push(event)
  }
  return events
}

describe('InMemoryEventStore', () => {
  it('appends events and reads them back in order', async () => {
    const store = new InMemoryEventStore()
    const first = makeEvent()
    const second = makeEvent()

    await store.appendToStream('stream-1', [first, second])

    const read = await drain(store.readFromStream('stream-1'))
    expect(read.map((e) => e.metadata.eventId)).toEqual([
      first.metadata.eventId,
      second.metadata.eventId,
    ])
  })

  it('throws StreamNotFoundError when reading an unknown stream', async () => {
    const store = new InMemoryEventStore()

    await expect(drain(store.readFromStream('missing'))).rejects.toBeInstanceOf(
      StreamNotFoundError,
    )
  })

  it('reports stream existence', async () => {
    const store = new InMemoryEventStore()

    expect(await store.streamExists('stream-1')).toBe(false)
    await store.appendToStream('stream-1', [makeEvent()])
    expect(await store.streamExists('stream-1')).toBe(true)
  })

  it('treats an empty append as a no-op', async () => {
    const store = new InMemoryEventStore()

    await store.appendToStream('stream-1', [])

    expect(await store.streamExists('stream-1')).toBe(false)
  })

  it('accepts a contiguous append with the expected version', async () => {
    const store = new InMemoryEventStore()

    await store.appendToStream('stream-1', [makeEvent()])
    await store.appendToStream('stream-1', [makeEvent()], {
      expectedVersion: BigInt(0),
    })

    const read = await drain(store.readFromStream('stream-1'))
    expect(read).toHaveLength(2)
  })

  it('rejects a stale writer with StreamRevisionMismatchError', async () => {
    const store = new InMemoryEventStore()
    await store.appendToStream('stream-1', [makeEvent()])

    await expect(
      store.appendToStream('stream-1', [makeEvent()], {
        expectedVersion: BigInt(-1),
      }),
    ).rejects.toBeInstanceOf(StreamRevisionMismatchError)
  })

  describe('multiStreamAppend', () => {
    it('appends to several streams atomically when versions match', async () => {
      const store = new InMemoryEventStore()

      await store.multiStreamAppend([
        { streamName: 'stream-a', events: [makeEvent()] },
        { streamName: 'stream-b', events: [makeEvent()] },
      ])

      expect(await store.streamExists('stream-a')).toBe(true)
      expect(await store.streamExists('stream-b')).toBe(true)
    })

    it('rejects and writes nothing when any expected version is stale', async () => {
      const store = new InMemoryEventStore()
      await store.appendToStream('stream-a', [makeEvent()])

      await expect(
        store.multiStreamAppend([
          {
            streamName: 'stream-a',
            events: [makeEvent()],
            options: { expectedVersion: BigInt(-1) },
          },
          { streamName: 'stream-b', events: [makeEvent()] },
        ]),
      ).rejects.toBeInstanceOf(StreamRevisionMismatchError)

      expect(await store.streamExists('stream-b')).toBe(false)
    })
  })
})

describe('parseEventData', () => {
  it('revives ISO date strings into Date instances', () => {
    const parsed = parseEventData({ at: '2023-04-15T10:00:00.000Z' })

    expect(parsed.at).toBeInstanceOf(Date)
  })

  it('recurses into nested objects and arrays', () => {
    const parsed = parseEventData({
      nested: { at: '2023-04-15T10:00:00.000Z' },
      list: ['2023-04-15T10:00:00.000Z'],
    })

    const nested = parsed.nested as { at: unknown }
    const list = parsed.list as unknown[]
    expect(nested.at).toBeInstanceOf(Date)
    expect(list[0]).toBeInstanceOf(Date)
  })

  it('leaves non-date values untouched', () => {
    const parsed = parseEventData({ name: 'invoice', count: 3, flag: true })

    expect(parsed).toEqual({ name: 'invoice', count: 3, flag: true })
  })
})

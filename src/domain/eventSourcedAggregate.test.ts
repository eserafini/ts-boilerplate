import { CausationId, type Event, PerformedBy } from './event.js'
import { EventSourcedAggregate } from './eventSourcedAggregate.js'

type CounterState = { total: number }
type Incremented = Event<'Incremented', { by: number }>

class Counter extends EventSourcedAggregate<CounterState, Incremented> {
  protected override initialState(): Partial<CounterState> {
    return { total: 0 }
  }

  increment(by: number, occurredAt?: Date): this {
    return this.recordThat('Incremented', { by }, undefined, occurredAt)
  }

  incrementAudited(by: number, userId: string): this {
    return this.recordThat(
      'Incremented',
      { by },
      {
        performedBy: PerformedBy.user(userId),
        causationId: new CausationId('cause-1'),
      },
    )
  }

  incrementOnce(by: number, idempotencyKey: string): this {
    return this.recordThat('Incremented', { by }, { idempotencyKey })
  }

  protected override apply(event: Incremented): void {
    this.state = { total: this.state.total + event.data.by }
  }

  get total(): number {
    return this.state.total
  }
}

describe('EventSourcedAggregate', () => {
  it('applies recorded events to state', () => {
    const counter = new Counter({ aggregateId: 'c-1' })

    counter.increment(3).increment(4)

    expect(counter.total).toBe(7)
  })

  it('queues uncommitted events and clears them on pull', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.increment(1).increment(2)

    expect(counter.uncommittedEventCount()).toBe(2)

    const events = counter.pullUncommittedEvents()

    expect(events).toHaveLength(2)
    expect(counter.uncommittedEventCount()).toBe(0)
    expect(counter.pullUncommittedEvents()).toHaveLength(0)
  })

  it('stamps standard metadata on each event', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.increment(5)

    const [event] = counter.pullUncommittedEvents()

    expect(event).toBeDefined()
    expect(event?.type).toBe('Incremented')
    expect(event?.metadata.eventType).toBe('Incremented')
    expect(event?.metadata.aggregateId).toBe('c-1')
    expect(event?.metadata.aggregateType).toBe('Counter')
    expect(event?.metadata.version).toBe('v1')
    expect(event?.metadata.eventId).toEqual(expect.any(String))
    expect(event?.metadata.eventId.length).toBeGreaterThan(0)
  })

  it('stamps the provided occurredAt', () => {
    const occurredAt = new Date('2023-04-15T10:00:00.000Z')
    const counter = new Counter({ aggregateId: 'c-1' })

    counter.increment(1, occurredAt)

    const [event] = counter.pullUncommittedEvents()
    expect(event?.metadata.occurredAt).toBe(occurredAt)
  })

  it('defaults occurredAt to ~now', () => {
    const before = Date.now()
    const counter = new Counter({ aggregateId: 'c-1' })

    counter.increment(1)
    const after = Date.now()

    const [event] = counter.pullUncommittedEvents()
    const occurredAt = event?.metadata.occurredAt.getTime() ?? 0
    expect(occurredAt).toBeGreaterThanOrEqual(before)
    expect(occurredAt).toBeLessThanOrEqual(after)
  })

  it('records causationId and performedBy metadata when provided', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.incrementAudited(2, 'u-1')

    const [event] = counter.pullUncommittedEvents()
    expect(event?.metadata.performedBy).toBe('User:u-1')
    expect(event?.metadata.causationId).toBe('cause-1')
  })

  it('omits optional metadata when not provided', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.increment(1)

    const [event] = counter.pullUncommittedEvents()
    expect(event?.metadata.performedBy).toBeUndefined()
    expect(event?.metadata.causationId).toBeUndefined()
    expect(event?.metadata.idempotencyKey).toBeUndefined()
  })

  it('records an idempotencyKey when provided', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.incrementOnce(2, 'dedup-1')

    const [event] = counter.pullUncommittedEvents()
    expect(event?.metadata.idempotencyKey).toBe('dedup-1')
  })

  it('builds the stream name from type and id', () => {
    const counter = new Counter({ aggregateId: 'c-1' })

    expect(counter.streamName()).toBe('Counter-c-1')
    expect(counter.aggregateType()).toBe('Counter')
    expect(counter.aggregateId()).toBe('c-1')
  })

  it('honours an explicit aggregateType', () => {
    const counter = new Counter({ aggregateId: 'c-1', aggregateType: 'Tally' })

    expect(counter.aggregateType()).toBe('Tally')
    expect(counter.streamName()).toBe('Tally-c-1')
  })

  it('starts at revision -1 before any events are applied', () => {
    expect(new Counter({ aggregateId: 'c-1' }).revision()).toBe(BigInt(-1))
  })

  it('rehydrates state and revision from a stream', () => {
    const source = new Counter({ aggregateId: 'c-1' })
    source.increment(3).increment(4)
    const events = source.pullUncommittedEvents()

    const rebuilt = new Counter({ aggregateId: 'c-1' }).rehydrate(events)

    expect(rebuilt.total).toBe(7)
    expect(rebuilt.revision()).toBe(BigInt(1))
  })

  it('advances the revision when events are marked committed', () => {
    const counter = new Counter({ aggregateId: 'c-1' })
    counter.increment(1).increment(2)

    expect(counter.revision()).toBe(BigInt(-1))

    counter.markEventsCommitted(2)
    expect(counter.revision()).toBe(BigInt(1))

    counter.markEventsCommitted(0)
    expect(counter.revision()).toBe(BigInt(1))
  })
})

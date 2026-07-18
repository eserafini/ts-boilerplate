import type { Event } from '../../../domain/event.js'
import { EventSourcedAggregate } from '../../../domain/eventSourcedAggregate.js'
import {
  DomainError,
  type DomainResult,
  error,
  ok,
} from '../../../domain/shared/index.js'
import { InMemoryEventBus } from '../../messaging/eventbus/inMemoryEventBus.js'
import { InMemoryEventStore } from '../eventstore.js'
import {
  AbstractEventStoreRepository,
  AggregateVersionMismatchError,
} from './abstractEventStoreRepository.js'

type CounterState = { total: number }
type Incremented = Event<'Incremented', { by: number }>

class Counter extends EventSourcedAggregate<CounterState, Incremented> {
  protected override initialState(): Partial<CounterState> {
    return { total: 0 }
  }

  increment(by: number): DomainResult<Counter> {
    if (by <= 0) {
      return error(new DomainError('increment must be positive'))
    }
    this.recordThat('Incremented', { by })
    return ok(this)
  }

  protected override apply(event: Incremented): void {
    this.state = { total: this.state.total + event.data.by }
  }

  get total(): number {
    return this.state.total
  }
}

class CounterRepository extends AbstractEventStoreRepository<
  CounterState,
  Incremented,
  Counter
> {
  constructor(store: InMemoryEventStore, bus?: InMemoryEventBus) {
    super(Counter, store, bus)
  }
}

const seededCounter = (id: string, by = 1): Counter => {
  const counter = new Counter({ aggregateId: id })
  counter.increment(by)
  return counter
}

describe('AbstractEventStoreRepository', () => {
  it('saves uncommitted events and rehydrates them via findById', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())

    await repo.save(seededCounter('c-1', 5))
    const loaded = await repo.findById('c-1')

    expect(loaded?.total).toBe(5)
    expect(loaded?.revision()).toBe(BigInt(0))
  })

  it('publishes appended events to the bus', async () => {
    const bus = new InMemoryEventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    bus.subscribe('Incremented', handler)
    const repo = new CounterRepository(new InMemoryEventStore(), bus)

    await repo.save(seededCounter('c-1'))

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('returns null for an unknown aggregate', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())

    expect(await repo.findById('nope')).toBeNull()
  })

  it('is a no-op when there is nothing to save', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())

    await repo.save(new Counter({ aggregateId: 'c-1' }))

    expect(await repo.findById('c-1')).toBeNull()
  })

  it('reports existence', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())

    expect(await repo.exists('c-1')).toBe(false)
    await repo.save(seededCounter('c-1'))
    expect(await repo.exists('c-1')).toBe(true)
  })

  describe('operate', () => {
    it('loads, mutates and saves the aggregate', async () => {
      const repo = new CounterRepository(new InMemoryEventStore())
      await repo.save(seededCounter('c-1', 2))

      await repo.operate('c-1', async (counter) => counter.increment(3))

      expect((await repo.findById('c-1'))?.total).toBe(5)
    })

    it('throws when the aggregate does not exist', async () => {
      const repo = new CounterRepository(new InMemoryEventStore())

      await expect(
        repo.operate('missing', async (counter) => counter.increment(1)),
      ).rejects.toBeInstanceOf(DomainError)
    })

    it('surfaces a domain error and does not persist the mutation', async () => {
      const repo = new CounterRepository(new InMemoryEventStore())
      await repo.save(seededCounter('c-1', 4))

      await expect(
        repo.operate('c-1', async (counter) => counter.increment(-1)),
      ).rejects.toThrow('increment must be positive')

      expect((await repo.findById('c-1'))?.total).toBe(4)
    })
  })

  it('advances the revision after save so the same instance can be reused', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())
    const counter = seededCounter('c-1', 1)

    await repo.save(counter)
    expect(counter.revision()).toBe(BigInt(0))

    counter.increment(2)
    await repo.save(counter)
    expect(counter.revision()).toBe(BigInt(1))

    expect((await repo.findById('c-1'))?.total).toBe(3)
  })

  it('maps a concurrent write to AggregateVersionMismatchError', async () => {
    const repo = new CounterRepository(new InMemoryEventStore())
    await repo.save(seededCounter('c-1', 1))

    const first = await repo.findById('c-1')
    const second = await repo.findById('c-1')
    expect(first && second).toBeTruthy()

    second!.increment(2)
    await repo.save(second!)

    first!.increment(3)
    await expect(repo.save(first!)).rejects.toBeInstanceOf(
      AggregateVersionMismatchError,
    )
  })
})

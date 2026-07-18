import type { Event } from '../../../domain/event.js'
import type { DomainEventPublisher } from '../../../domain/eventBus.js'
import type { EventSourcedAggregate } from '../../../domain/eventSourcedAggregate.js'
import {
  type DomainResult,
  EntityNotFoundError,
} from '../../../domain/shared/index.js'
import {
  type EventStore,
  StreamNotFoundError,
  StreamRevisionMismatchError,
} from '../eventstore.js'

type AggregateConstructor<T> = new (params: {
  aggregateId: string
  aggregateType?: string
}) => T

export class AggregateVersionMismatchError extends Error {
  constructor(
    aggregateId: string,
    expectedVersion: string,
    actualVersion: string,
  ) {
    super(
      `Aggregate ${aggregateId} version mismatch: expected ${expectedVersion}, actual ${actualVersion}`,
    )
    this.name = 'AggregateVersionMismatchError'
  }
}

export abstract class AbstractEventStoreRepository<
  S,
  E extends Event,
  T extends EventSourcedAggregate<S, E>,
> {
  constructor(
    private readonly aggregateConstructor: AggregateConstructor<T>,
    protected readonly eventStore: EventStore,
    private readonly publisher?: DomainEventPublisher,
  ) {}

  async save(aggregate: T): Promise<void> {
    const events = aggregate.pullUncommittedEvents()
    if (events.length === 0) {
      return
    }

    try {
      await this.eventStore.appendToStream(aggregate.streamName(), events, {
        expectedVersion: aggregate.revision(),
      })
    } catch (err) {
      if (err instanceof StreamRevisionMismatchError) {
        throw new AggregateVersionMismatchError(
          aggregate.aggregateId(),
          aggregate.revision().toString(),
          err.actualVersion,
        )
      }
      throw err
    }

    aggregate.markEventsCommitted(events.length)

    if (this.publisher) {
      await this.publisher.publish(events)
    }
  }

  async saveMany(aggregates: T[]): Promise<void> {
    const perAggregate = aggregates.map((aggregate) => ({
      aggregate,
      events: aggregate.pullUncommittedEvents(),
    }))

    await this.eventStore.multiStreamAppend(
      perAggregate.map(({ aggregate, events }) => ({
        streamName: aggregate.streamName(),
        events,
        options: { expectedVersion: aggregate.revision() },
      })),
    )

    for (const { aggregate, events } of perAggregate) {
      aggregate.markEventsCommitted(events.length)
    }

    if (this.publisher) {
      for (const { events } of perAggregate) {
        await this.publisher.publish(events)
      }
    }
  }

  async findById(id: string): Promise<T | null> {
    const aggregate = new this.aggregateConstructor({ aggregateId: id })
    const events: E[] = []

    try {
      for await (const event of this.eventStore.readFromStream(
        aggregate.streamName(),
      )) {
        events.push(event as E)
      }
    } catch (err) {
      if (err instanceof StreamNotFoundError) {
        return null
      }
      throw err
    }

    return aggregate.rehydrate(events)
  }

  async exists(id: string): Promise<boolean> {
    const aggregate = new this.aggregateConstructor({ aggregateId: id })
    return this.eventStore.streamExists(aggregate.streamName())
  }

  async operate(
    id: string,
    operation: (aggregate: T) => Promise<DomainResult<T, Error> | void>,
  ): Promise<void> {
    const aggregate = await this.findById(id)
    if (!aggregate) {
      throw new EntityNotFoundError(
        `${this.aggregateConstructor.name} of id ${id} not found`,
      )
    }

    const result = await operation(aggregate)
    if (result && result.isError()) {
      throw result.error
    }

    await this.save(aggregate)
  }
}

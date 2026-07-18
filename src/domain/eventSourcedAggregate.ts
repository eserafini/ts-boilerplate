import { v7 as uuidv7 } from 'uuid'

import type { CausationId, Event, EventMetadata, PerformedBy } from './event.js'
import { eventEvolutions } from './eventEvolutions.js'

type AdditionalMetadata<T extends Event> = {
  causationId?: CausationId
  performedBy?: PerformedBy
  idempotencyKey?: string
} & Omit<T['metadata'], keyof EventMetadata>

export abstract class EventSourcedAggregate<S, E extends Event> {
  protected state: S
  private readonly aggId: string
  private readonly aggType: string
  private uncommittedEvents: E[] = []
  private currentRevision = BigInt(-1)

  constructor(params: { aggregateId: string; aggregateType?: string }) {
    this.aggId = params.aggregateId
    this.aggType = params.aggregateType ?? this.constructor.name
    this.state = this.initialState() as S
  }

  protected createEvent<T extends E>(
    type: T['type'],
    data: T['data'],
    aggregateId: string,
    additionalMetadata: AdditionalMetadata<T> = {} as AdditionalMetadata<T>,
    occurredAt: Date = new Date(),
  ): T {
    const baseMetadata: EventMetadata = {
      eventId: uuidv7(),
      eventType: type,
      aggregateId,
      aggregateType: this.aggType,
      version: eventEvolutions.currentVersionOf(type),
      occurredAt,
      ...(additionalMetadata.causationId
        ? { causationId: additionalMetadata.causationId.toString() }
        : {}),
      ...(additionalMetadata.performedBy
        ? { performedBy: additionalMetadata.performedBy.toString() }
        : {}),
      ...(additionalMetadata.idempotencyKey
        ? { idempotencyKey: additionalMetadata.idempotencyKey }
        : {}),
    }

    const { causationId, performedBy, idempotencyKey, ...customMetadata } =
      additionalMetadata

    const metadata = {
      ...baseMetadata,
      ...customMetadata,
    } as T['metadata']

    return {
      type,
      data,
      metadata,
      kind: 'Event',
    } as T
  }

  protected recordThat<TEventType extends E['type']>(
    type: TEventType,
    data: Extract<E, { type: TEventType }>['data'],
    additionalMetadata?: AdditionalMetadata<Extract<E, { type: TEventType }>>,
    occurredAt?: Date,
  ): this {
    type TEvent = Extract<E, { type: TEventType }>
    const event = this.createEvent<TEvent>(
      type,
      data,
      this.aggId,
      additionalMetadata,
      occurredAt,
    )
    this.apply(event)
    this.uncommittedEvents.push(event)
    return this
  }

  pullUncommittedEvents(): E[] {
    const uncommittedEvents = [...this.uncommittedEvents]
    this.uncommittedEvents = []
    return uncommittedEvents
  }

  uncommittedEventCount(): number {
    return this.uncommittedEvents.length
  }

  rehydrate(events: E[]): this {
    for (const event of events) {
      this.apply(event)
      this.currentRevision++
    }
    return this
  }

  markEventsCommitted(count: number): this {
    if (count > 0) {
      this.currentRevision += BigInt(count)
    }
    return this
  }

  aggregateId(): string {
    return this.aggId
  }

  aggregateType(): string {
    return this.aggType
  }

  streamName(): string {
    return `${this.aggType}-${this.aggId}`
  }

  revision(): bigint {
    return this.currentRevision
  }

  protected initialState(): Partial<S> {
    return {}
  }

  protected abstract apply(event: E): void
}

import type {
  EventFilter,
  SubscriptionStart,
} from '../../../application/subscription.js'
import type { Event } from '../../../domain/event.js'

export type Position = { commit: bigint; prepare: bigint }

export interface EventEnvelope<T extends Event = Event> {
  readonly id: string
  readonly event: T
  readonly position: Position
}

export interface Subscription<T extends Event = Event> {
  readonly name: string
  readonly interestedIn: EventFilter
  [Symbol.asyncIterator](): AsyncIterator<EventEnvelope<T>>
  ack(event: EventEnvelope<T>): Promise<void>
  nack(
    event: EventEnvelope<T>,
    action: 'retry' | 'park',
    reason: string,
  ): Promise<void>
}

export type SubscriptionFactory = (
  name: string,
  interestedIn: EventFilter,
  startFrom: SubscriptionStart,
) => Subscription

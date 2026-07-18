import {
  type EventFilter,
  matchesEventFilter,
} from '../../../application/subscription.js'
import type { Event } from '../../../domain/event.js'
import type { InMemoryEventBus } from '../../messaging/eventbus/inMemoryEventBus.js'
import type {
  EventEnvelope,
  Subscription,
  SubscriptionFactory,
} from './subscription.js'

class InMemorySubscription implements Subscription {
  readonly name: string
  readonly interestedIn: EventFilter
  private readonly queue: EventEnvelope[] = []
  private notify: (() => void) | undefined = undefined
  private sequence = 0n

  constructor(name: string, interestedIn: EventFilter, bus: InMemoryEventBus) {
    this.name = name
    this.interestedIn = interestedIn
    bus.subscribeAll(async (event: Event) => {
      if (!matchesEventFilter(event.type, this.interestedIn)) {
        return
      }
      const position = { commit: this.sequence, prepare: this.sequence }
      this.sequence++
      this.queue.push({ id: event.metadata.eventId, event, position })
      this.notify?.()
    })
  }

  async *[Symbol.asyncIterator](): AsyncIterator<EventEnvelope> {
    for (;;) {
      while (this.queue.length > 0) {
        yield this.queue.shift()!
      }
      await new Promise<void>((resolve) => {
        this.notify = resolve
      })
      this.notify = undefined
    }
  }

  async ack(): Promise<void> {}

  async nack(): Promise<void> {}
}

export const inMemorySubscriptionFactory =
  (bus: InMemoryEventBus): SubscriptionFactory =>
  (name, interestedIn) =>
    new InMemorySubscription(name, interestedIn, bus)

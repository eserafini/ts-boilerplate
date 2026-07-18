import type { Event } from './event.js'

export type DomainEventHandler<E extends Event = Event> = (
  event: E,
) => Promise<void>

export interface DomainEventPublisher {
  publish(events: Event | Event[]): Promise<void>
}

export interface DomainEventSubscriber {
  subscribe<E extends Event>(
    eventType: E['type'],
    handler: DomainEventHandler<E>,
  ): void
  unsubscribe<E extends Event>(
    eventType: E['type'],
    handler: DomainEventHandler<E>,
  ): void
}

export interface DomainEventBus
  extends DomainEventPublisher, DomainEventSubscriber {}

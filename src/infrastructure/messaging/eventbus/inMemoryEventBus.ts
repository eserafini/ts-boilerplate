import type { Event } from '../../../domain/event.js'
import type {
  DomainEventBus,
  DomainEventHandler,
} from '../../../domain/eventBus.js'

export class InMemoryEventBus implements DomainEventBus {
  private readonly handlers = new Map<string, Set<DomainEventHandler>>()
  private readonly wildcardHandlers = new Set<DomainEventHandler>()

  subscribe<E extends Event>(
    eventType: E['type'],
    handler: DomainEventHandler<E>,
  ): void {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, new Set())
    }
    this.handlers.get(eventType)!.add(handler as DomainEventHandler)
  }

  subscribeAll(handler: DomainEventHandler): void {
    this.wildcardHandlers.add(handler)
  }

  unsubscribe<E extends Event>(
    eventType: E['type'],
    handler: DomainEventHandler<E>,
  ): void {
    this.handlers.get(eventType)?.delete(handler as DomainEventHandler)
  }

  async publish(events: Event | Event[]): Promise<void> {
    const eventList = Array.isArray(events) ? events : [events]
    for (const event of eventList) {
      await this.dispatch(event)
    }
  }

  private async dispatch(event: Event): Promise<void> {
    const typed = this.handlers.get(event.type)
    const handlers = [...this.wildcardHandlers, ...(typed ?? [])]
    if (handlers.length === 0) {
      return
    }
    await Promise.all(handlers.map((handler) => handler(event)))
  }
}

import type { Event } from '../domain/event.js'
import type { EventFilter } from './subscription.js'

export interface Saga<T extends Event = Event> {
  readonly name: string
  readonly interestedIn: EventFilter
  handle(event: T): Promise<void>
}

import { DomainError } from './shared/index.js'

export class CausationId {
  constructor(private readonly causationId: string) {}

  toString(): string {
    return this.causationId
  }

  static byEvent(event: Event): CausationId {
    return new CausationId(
      `Event:${event.metadata.eventType}:${event.metadata.eventId}`,
    )
  }
}

export class PerformedBy {
  constructor(private readonly performedBy: string) {}

  static user(userId: string): PerformedBy {
    if (userId.length === 0) {
      throw new DomainError('Performed by user ID is required')
    }

    if (userId.length > 200) {
      throw new DomainError('Performed by user ID is too long')
    }

    return new PerformedBy(`User:${userId}`)
  }

  static system(): PerformedBy {
    return new PerformedBy('System')
  }

  toString(): string {
    return this.performedBy
  }

  static fromPlain(plain: PlainPerformedBy): PerformedBy {
    if (plain.type === 'User') {
      if (!plain.userId) {
        throw new DomainError('User ID is required')
      }
      return PerformedBy.user(plain.userId)
    }
    return PerformedBy.system()
  }
}

export type PlainPerformedBy = {
  type: 'User' | 'System'
  userId?: string
}

export type EventMetadata = {
  eventId: string
  eventType: string
  aggregateId: string
  aggregateType: string
  version: string
  occurredAt: Date
  causationId?: string
  performedBy?: string
  idempotencyKey?: string
}

export type Event<
  EventType extends string = string,
  EventData extends Record<string, unknown> = Record<string, unknown>,
  CustomMetadata extends Record<string, unknown> = Record<string, unknown>,
> = Readonly<{
  type: EventType
  data: EventData
  metadata: EventMetadata & CustomMetadata
}> & { readonly kind?: 'Event' }

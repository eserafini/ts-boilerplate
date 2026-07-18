import {
  type AllStreamResolvedEvent,
  type AppendStreamState,
  jsonEvent,
  type JSONType,
  KurrentDBClient,
  NO_STREAM,
  type ResolvedEvent,
  StreamNotFoundError as KurrentStreamNotFoundError,
  WrongExpectedVersionError,
} from '@kurrent/kurrentdb-client'

import type { Event, EventMetadata } from '../../domain/event.js'
import { eventUpcasterChain } from '../../domain/eventEvolutions.js'
import type { EventUpcasterChain } from '../../domain/eventUpcasting.js'
import {
  type AppendToStreamOptions,
  type EventStore,
  parseEventData,
  type StreamAppend,
  StreamNotFoundError,
  StreamRevisionMismatchError,
} from './eventstore.js'

export class KurrentDBEventStore implements EventStore {
  constructor(private readonly client: KurrentDBClient) {}

  static fromConnectionString(connectionString: string): KurrentDBEventStore {
    return new KurrentDBEventStore(
      KurrentDBClient.connectionString(connectionString),
    )
  }

  async appendToStream(
    streamName: string,
    events: Event[],
    options?: AppendToStreamOptions,
  ): Promise<void> {
    if (events.length === 0) {
      return
    }
    try {
      await this.client.appendToStream(streamName, this.mapEvents(events), {
        streamState: this.toStreamState(options),
      })
    } catch (err) {
      throw this.mapError(err)
    }
  }

  async multiStreamAppend(operations: StreamAppend[]): Promise<void> {
    const pending = operations.filter((op) => op.events.length > 0)
    if (pending.length === 0) {
      return
    }
    try {
      await this.client.multiStreamAppend(
        pending.map((op) => ({
          streamName: op.streamName,
          events: this.mapEvents(op.events),
          expectedState: this.toStreamState(op.options),
        })),
      )
    } catch (err) {
      throw this.mapError(err)
    }
  }

  async *readFromStream(streamName: string): AsyncGenerator<Event> {
    try {
      for await (const resolved of this.client.readStream(streamName)) {
        const event = parseAndUpcast(resolved)
        if (event) {
          yield event
        }
      }
    } catch (err) {
      if (err instanceof KurrentStreamNotFoundError) {
        throw new StreamNotFoundError(streamName)
      }
      throw err
    }
  }

  async streamExists(streamName: string): Promise<boolean> {
    try {
      for await (const _ of this.client.readStream(streamName, {
        maxCount: 1,
      })) {
        return true
      }
      return false
    } catch (err) {
      if (err instanceof KurrentStreamNotFoundError) {
        return false
      }
      throw err
    }
  }

  private mapEvents(events: Event[]) {
    return events.map((event) => {
      const { eventId, eventType, occurredAt, ...rest } = event.metadata
      return jsonEvent({
        id: eventId,
        type: eventType,
        data: event.data as JSONType,
        metadata: {
          ...rest,
          occurredAt:
            occurredAt instanceof Date ? occurredAt.toISOString() : occurredAt,
        } as JSONType,
      })
    })
  }

  private toStreamState(options?: AppendToStreamOptions): AppendStreamState {
    return options?.expectedVersion !== undefined &&
      options.expectedVersion >= BigInt(0)
      ? options.expectedVersion
      : NO_STREAM
  }

  private mapError(err: unknown): Error {
    if (err instanceof WrongExpectedVersionError) {
      return new StreamRevisionMismatchError(
        err.streamName,
        err.expectedState.toString(),
        err.actualState.toString(),
      )
    }
    return err instanceof Error ? err : new Error(String(err))
  }
}

export function parseEvent(
  resolved: ResolvedEvent | AllStreamResolvedEvent,
): Event | null {
  const event = resolved.event
  if (!event) {
    return null
  }

  const metadata = (event.metadata ?? {}) as Partial<EventMetadata> & {
    occurredAt?: string | Date
  }

  return {
    type: event.type,
    data: parseEventData((event.data ?? {}) as Record<string, unknown>),
    kind: 'Event',
    metadata: {
      ...(metadata as EventMetadata),
      eventId: event.id,
      eventType: event.type,
      occurredAt: metadata.occurredAt
        ? new Date(metadata.occurredAt)
        : new Date(),
    },
  }
}

export function parseAndUpcast(
  resolved: ResolvedEvent | AllStreamResolvedEvent,
  upcasters: EventUpcasterChain = eventUpcasterChain,
): Event | null {
  const parsed = parseEvent(resolved)
  if (!parsed) {
    return null
  }
  const upcasted = upcasters.upcast(parsed)
  if (upcasted === parsed) {
    return parsed
  }
  return { ...upcasted, kind: 'Event' }
}

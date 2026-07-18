import type { Event } from '../../domain/event.js'

export type AppendToStreamOptions = {
  expectedVersion?: bigint
}

export type StreamAppend = {
  streamName: string
  events: Event[]
  options?: AppendToStreamOptions
}

export class StreamNotFoundError extends Error {
  constructor(streamName: string) {
    super(`Stream ${streamName} not found`)
    this.name = 'StreamNotFoundError'
  }
}

export class StreamRevisionMismatchError extends Error {
  constructor(
    streamName: string,
    public readonly expectedVersion: string,
    public readonly actualVersion: string,
  ) {
    super(
      `Stream ${streamName} revision mismatch: expected ${expectedVersion}, actual ${actualVersion}`,
    )
    this.name = 'StreamRevisionMismatchError'
  }
}

export interface EventStore {
  appendToStream(
    streamName: string,
    events: Event[],
    options?: AppendToStreamOptions,
  ): Promise<void>
  multiStreamAppend(operations: StreamAppend[]): Promise<void>
  readFromStream(streamName: string): AsyncGenerator<Event>
  streamExists(streamName: string): Promise<boolean>
}

export class InMemoryEventStore implements EventStore {
  private readonly streams = new Map<string, Event[]>()

  async appendToStream(
    streamName: string,
    events: Event[],
    options?: AppendToStreamOptions,
  ): Promise<void> {
    if (events.length === 0) {
      return
    }
    this.checkRevision(streamName, options?.expectedVersion)
    const stream = this.streams.get(streamName) ?? []
    this.streams.set(streamName, [...stream, ...events])
  }

  async multiStreamAppend(operations: StreamAppend[]): Promise<void> {
    for (const op of operations) {
      this.checkRevision(op.streamName, op.options?.expectedVersion)
    }
    for (const op of operations) {
      if (op.events.length === 0) {
        continue
      }
      const stream = this.streams.get(op.streamName) ?? []
      this.streams.set(op.streamName, [...stream, ...op.events])
    }
  }

  async *readFromStream(streamName: string): AsyncGenerator<Event> {
    const stream = this.streams.get(streamName)
    if (!stream || stream.length === 0) {
      throw new StreamNotFoundError(streamName)
    }
    for (const event of stream) {
      yield event
    }
  }

  async streamExists(streamName: string): Promise<boolean> {
    const stream = this.streams.get(streamName)
    return stream !== undefined && stream.length > 0
  }

  private checkRevision(streamName: string, expectedVersion?: bigint): void {
    const stream = this.streams.get(streamName)
    const currentRevision =
      stream && stream.length > 0 ? BigInt(stream.length - 1) : BigInt(-1)
    const expected = expectedVersion ?? BigInt(-1)
    if (expected !== currentRevision) {
      throw new StreamRevisionMismatchError(
        streamName,
        expected.toString(),
        currentRevision.toString(),
      )
    }
  }
}

const ISO_DATE_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/

export function parseEventField(value: unknown): unknown {
  if (value instanceof Date) {
    return value
  }
  if (typeof value === 'string' && ISO_DATE_REGEX.test(value)) {
    const date = new Date(value)
    if (!isNaN(date.getTime())) {
      return date
    }
  }
  if (Array.isArray(value)) {
    return value.map(parseEventField)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        parseEventField(v),
      ]),
    )
  }
  return value
}

export function parseEventData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    result[key] = parseEventField(value)
  }
  return result
}

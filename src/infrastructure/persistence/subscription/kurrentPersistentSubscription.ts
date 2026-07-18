import {
  CancelledError,
  END,
  eventTypeFilter,
  type KurrentDBClient,
  PARK,
  PersistentSubscriptionDroppedError,
  PersistentSubscriptionExistsError,
  type PersistentSubscriptionToAll,
  persistentSubscriptionToAllSettingsFromDefaults,
  type ResolvedEvent,
  RETRY,
  START,
  UnavailableError,
} from '@kurrent/kurrentdb-client'

import type {
  EventFilter,
  SubscriptionStart,
} from '../../../application/subscription.js'
import type { Logger } from '../../../domain/shared/index.js'
import { parseAndUpcast } from '../kurrentEventStore.js'
import type {
  EventEnvelope,
  Subscription,
  SubscriptionFactory,
} from './subscription.js'

const RECONNECT_DELAY_MS = 3000

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

class KurrentPersistentSubscription implements Subscription {
  readonly name: string
  readonly interestedIn: EventFilter
  private readonly startFrom: SubscriptionStart
  private current?: PersistentSubscriptionToAll
  private readonly pending = new Map<string, ResolvedEvent>()

  constructor(
    private readonly client: KurrentDBClient,
    name: string,
    interestedIn: EventFilter,
    startFrom: SubscriptionStart,
    private readonly logger: Logger,
  ) {
    this.name = name
    this.interestedIn = interestedIn
    this.startFrom = startFrom
  }

  async *[Symbol.asyncIterator](): AsyncIterator<EventEnvelope> {
    await this.ensurePersistentSubscription()

    for (;;) {
      this.current = this.client.subscribeToPersistentSubscriptionToAll(
        this.name,
        { bufferSize: 64 },
      )

      try {
        for await (const resolved of this.current) {
          if (!resolved.event) {
            await this.current.ack(resolved)
            continue
          }

          const event = parseAndUpcast(resolved)
          if (!event) {
            await this.current.ack(resolved)
            continue
          }

          const envelope: EventEnvelope = {
            id: resolved.event.id,
            event,
            position: resolved.event.position,
          }
          this.pending.set(envelope.id, resolved)
          yield envelope
        }
        return
      } catch (err) {
        if (
          err instanceof PersistentSubscriptionDroppedError ||
          err instanceof CancelledError ||
          err instanceof UnavailableError
        ) {
          this.logger.error(
            `Persistent subscription ${this.name} dropped, reconnecting in ${RECONNECT_DELAY_MS}ms`,
            { err },
          )
          await delay(RECONNECT_DELAY_MS)
          continue
        }
        throw err
      }
    }
  }

  async ack(event: EventEnvelope): Promise<void> {
    const resolved = this.take(event.id)
    if (resolved) {
      await this.subscription().ack(resolved)
    }
  }

  async nack(
    event: EventEnvelope,
    action: 'retry' | 'park',
    reason: string,
  ): Promise<void> {
    const resolved = this.take(event.id)
    if (resolved) {
      await this.subscription().nack(
        action === 'park' ? PARK : RETRY,
        reason,
        resolved,
      )
    }
  }

  private take(id: string): ResolvedEvent | undefined {
    const resolved = this.pending.get(id)
    this.pending.delete(id)
    return resolved
  }

  private subscription(): PersistentSubscriptionToAll {
    if (!this.current) {
      throw new Error(`Subscription ${this.name} not started`)
    }
    return this.current
  }

  private async ensurePersistentSubscription(): Promise<void> {
    try {
      await this.client.createPersistentSubscriptionToAll(
        this.name,
        persistentSubscriptionToAllSettingsFromDefaults({
          startFrom: this.startFrom === 'start' ? START : END,
        }),
        { filter: this.streamFilter() },
      )
    } catch (err) {
      if (err instanceof PersistentSubscriptionExistsError) {
        return
      }
      throw err
    }
  }

  private streamFilter() {
    if ('regex' in this.interestedIn) {
      if (this.interestedIn.regex.flags !== '') {
        throw new Error(
          `EventFilter regex for subscription "${this.name}" uses unsupported flags ("${this.interestedIn.regex.flags}"); KurrentDB's $all filter matches the pattern source only — use a flag-less RegExp.`,
        )
      }
      return eventTypeFilter({ regex: this.interestedIn.regex.source })
    }
    return eventTypeFilter({ prefixes: this.interestedIn.prefixes })
  }
}

export const kurrentSubscriptionFactory =
  (client: KurrentDBClient, logger: Logger): SubscriptionFactory =>
  (name, interestedIn, startFrom) =>
    new KurrentPersistentSubscription(
      client,
      name,
      interestedIn,
      startFrom,
      logger,
    )

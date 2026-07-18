import type { EventFilter } from '../../application/subscription.js'
import type { Event } from '../../domain/event.js'
import { DomainError, type Logger } from '../../domain/shared/index.js'
import type {
  EventEnvelope,
  Subscription,
  SubscriptionFactory,
} from './subscription/subscription.js'

export interface Projection<T extends Event = Event> {
  readonly name: string
  readonly interestedIn: EventFilter
  project(event: EventEnvelope<T>): Promise<void>
}

class ProjectionRunner {
  constructor(
    private readonly subscription: Subscription,
    private readonly projection: Projection,
    private readonly logger: Logger,
  ) {}

  get name(): string {
    return this.projection.name
  }

  async start(): Promise<void> {
    this.logger.info('Projection started', { projection: this.projection.name })
    for await (const envelope of this.subscription) {
      try {
        await this.projection.project(envelope)
        await this.subscription.ack(envelope)
      } catch (err) {
        const action = err instanceof DomainError ? 'park' : 'retry'
        this.logger.error(
          `Projection ${this.projection.name} failed on ${envelope.event.type}`,
          {
            eventId: envelope.event.metadata.eventId,
            aggregateId: envelope.event.metadata.aggregateId,
            err,
          },
        )
        await this.subscription.nack(
          envelope,
          action,
          err instanceof Error ? err.message : 'Unknown error',
        )
      }
    }
  }
}

export class ProjectionManager {
  private readonly runners: ProjectionRunner[] = []

  constructor(
    private readonly subscriptionFactory: SubscriptionFactory,
    private readonly logger: Logger,
  ) {}

  register(projection: Projection): this {
    const subscription = this.subscriptionFactory(
      projection.name,
      projection.interestedIn,
      'start',
    )
    this.runners.push(
      new ProjectionRunner(subscription, projection, this.logger),
    )
    return this
  }

  start(): void {
    for (const runner of this.runners) {
      runner.start().catch((err) => {
        this.logger.error(`Projection ${runner.name} runner stopped`, { err })
      })
    }
  }
}

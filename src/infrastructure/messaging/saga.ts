import type { Saga } from '../../application/saga.js'
import { DomainError, type Logger } from '../../domain/shared/index.js'
import type {
  Subscription,
  SubscriptionFactory,
} from '../persistence/subscription/subscription.js'

class SagaRunner {
  constructor(
    private readonly subscription: Subscription,
    private readonly saga: Saga,
    private readonly logger: Logger,
  ) {}

  get name(): string {
    return this.saga.name
  }

  async start(): Promise<void> {
    this.logger.info('Saga started', { saga: this.saga.name })
    for await (const envelope of this.subscription) {
      try {
        await this.saga.handle(envelope.event)
        await this.subscription.ack(envelope)
      } catch (err) {
        const action = err instanceof DomainError ? 'park' : 'retry'
        this.logger.error(
          `Saga ${this.saga.name} failed on ${envelope.event.type}`,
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

export class SagaManager {
  private readonly runners: SagaRunner[] = []

  constructor(
    private readonly subscriptionFactory: SubscriptionFactory,
    private readonly logger: Logger,
  ) {}

  register(saga: Saga): this {
    const subscription = this.subscriptionFactory(
      saga.name,
      saga.interestedIn,
      'end',
    )
    this.runners.push(new SagaRunner(subscription, saga, this.logger))
    return this
  }

  start(): void {
    for (const runner of this.runners) {
      runner.start().catch((err) => {
        this.logger.error(`Saga ${runner.name} runner stopped`, { err })
      })
    }
  }
}

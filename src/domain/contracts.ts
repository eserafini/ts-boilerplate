import type { EventSourcedAggregate } from './eventSourcedAggregate.js'
import type { DomainResult } from './shared/index.js'

export interface EventSourcedAggregateRepository<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  T extends EventSourcedAggregate<any, any>,
> {
  findById(id: string): Promise<T | null>
  save(aggregate: T): Promise<void>
  saveMany(aggregates: T[]): Promise<void>
  operate(
    id: string,
    operation: (aggregate: T) => Promise<DomainResult<T, Error> | void>,
  ): Promise<void>
}

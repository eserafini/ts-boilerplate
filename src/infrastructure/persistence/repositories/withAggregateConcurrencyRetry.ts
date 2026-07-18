import type { Logger } from '../../../domain/shared/index.js'
import { AggregateVersionMismatchError } from './abstractEventStoreRepository.js'

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export async function withAggregateConcurrencyRetry<T>(
  operation: () => Promise<T>,
  options?: {
    retryAttempts?: number
    baseDelayMs?: number
    aggregateType?: string
    logger?: Logger
  },
): Promise<T> {
  const retryAttempts = options?.retryAttempts ?? 5
  const baseDelayMs = options?.baseDelayMs ?? 25
  const aggregateType = options?.aggregateType ?? 'unspecified'

  let lastError: AggregateVersionMismatchError | undefined

  for (let attempt = 1; attempt <= retryAttempts; attempt++) {
    try {
      return await operation()
    } catch (err) {
      if (!(err instanceof AggregateVersionMismatchError)) {
        throw err
      }
      lastError = err

      if (attempt === retryAttempts) {
        options?.logger?.error('Optimistic concurrency retries exhausted', {
          aggregateType,
          attempt,
          retryAttempts,
        })
        throw err
      }

      const delay = 2 ** (attempt - 1) * baseDelayMs
      options?.logger?.warn('Optimistic concurrency conflict, retrying', {
        aggregateType,
        attempt,
        retryAttempts,
        delay,
      })
      await sleep(delay)
    }
  }

  throw lastError ?? new Error('withAggregateConcurrencyRetry: no attempts run')
}

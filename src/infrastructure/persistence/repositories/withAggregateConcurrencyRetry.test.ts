import { AggregateVersionMismatchError } from './abstractEventStoreRepository.js'
import { withAggregateConcurrencyRetry } from './withAggregateConcurrencyRetry.js'

const mismatch = (): AggregateVersionMismatchError =>
  new AggregateVersionMismatchError('agg-1', '0', '1')

describe('withAggregateConcurrencyRetry', () => {
  it('returns the result without retrying on success', async () => {
    const operation = vi.fn().mockResolvedValue('done')

    const result = await withAggregateConcurrencyRetry(operation)

    expect(result).toBe('done')
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('retries a version mismatch and succeeds on a later attempt', async () => {
    const operation = vi
      .fn()
      .mockRejectedValueOnce(mismatch())
      .mockRejectedValueOnce(mismatch())
      .mockResolvedValue('done')

    const result = await withAggregateConcurrencyRetry(operation, {
      baseDelayMs: 0,
    })

    expect(result).toBe('done')
    expect(operation).toHaveBeenCalledTimes(3)
  })

  it('does not retry a non-concurrency error', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('boom'))

    await expect(
      withAggregateConcurrencyRetry(operation, { baseDelayMs: 0 }),
    ).rejects.toThrow('boom')
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('rethrows the mismatch once attempts are exhausted', async () => {
    const operation = vi.fn().mockRejectedValue(mismatch())

    await expect(
      withAggregateConcurrencyRetry(operation, {
        retryAttempts: 3,
        baseDelayMs: 0,
      }),
    ).rejects.toBeInstanceOf(AggregateVersionMismatchError)
    expect(operation).toHaveBeenCalledTimes(3)
  })
})

import {
  aggregateResultErrors,
  DomainError,
  EntityAlreadyExistsError,
  EntityNotFoundError,
  error,
  ok,
} from './result.js'

describe('DomainResult', () => {
  it('ok() carries the value and narrows via isOk', () => {
    const result = ok(42)

    expect(result.isOk()).toBe(true)
    expect(result.isError()).toBe(false)
    if (result.isOk()) {
      expect(result.value).toBe(42)
    }
  })

  it('ok() defaults to void when no value is passed', () => {
    const result = ok()

    expect(result.isOk()).toBe(true)
    expect(result.value).toBeUndefined()
  })

  it('error() carries the error and narrows via isError', () => {
    const err = new DomainError('boom')
    const result = error(err)

    expect(result.isError()).toBe(true)
    expect(result.isOk()).toBe(false)
    if (result.isError()) {
      expect(result.error).toBe(err)
    }
  })
})

describe('DomainError hierarchy', () => {
  it('names itself after the concrete subclass', () => {
    expect(new DomainError('x').name).toBe('DomainError')
    expect(new EntityNotFoundError('x').name).toBe('EntityNotFoundError')
    expect(new EntityAlreadyExistsError('x').name).toBe(
      'EntityAlreadyExistsError',
    )
  })

  it('keeps the DomainError prototype chain', () => {
    expect(new EntityNotFoundError('x')).toBeInstanceOf(DomainError)
    expect(new EntityAlreadyExistsError('x')).toBeInstanceOf(DomainError)
    expect(new DomainError('x')).toBeInstanceOf(Error)
  })
})

describe('aggregateResultErrors', () => {
  it('returns ok when every result is ok', () => {
    const result = aggregateResultErrors([ok(1), ok(2)])

    expect(result.isOk()).toBe(true)
  })

  it('collects every error message when any result fails', () => {
    const result = aggregateResultErrors([
      ok(1),
      error(new DomainError('first')),
      error(new DomainError('second')),
    ])

    expect(result.isError()).toBe(true)
    if (result.isError()) {
      expect(result.error).toBeInstanceOf(DomainError)
      expect(result.error.message).toContain('first')
      expect(result.error.message).toContain('second')
    }
  })
})

type BaseDomainResult<T, E> = {
  isOk(): this is DomainOk<T>
  isError(): this is DomainErr<E>
}

export type DomainOk<T> = BaseDomainResult<T, never> & {
  kind: 'ok'
  value: T
}

export type DomainErr<E = Error> = BaseDomainResult<never, E> & {
  kind: 'error'
  error: E
}

export type DomainResult<T, E = Error> = DomainOk<T> | DomainErr<E>

export const ok = <T = void>(value?: T): DomainOk<T> => ({
  isOk(): this is DomainOk<T> {
    return true
  },
  isError(): this is DomainErr<never> {
    return false
  },
  kind: 'ok',
  value: value as T,
})

export const error = <E = Error>(err: E): DomainErr<E> => ({
  isOk(): this is DomainOk<never> {
    return false
  },
  isError(): this is DomainErr<E> {
    return true
  },
  kind: 'error',
  error: err,
})

export type DomainErrorOptions = {
  code?: string
  details?: Record<string, unknown>
  cause?: unknown
}

export class DomainError extends Error {
  readonly code?: string
  readonly details?: Record<string, unknown>

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(
      message,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    )
    this.name = new.target.name
    if (options.code !== undefined) {
      this.code = options.code
    }
    if (options.details !== undefined) {
      this.details = options.details
    }
  }
}

export class EntityNotFoundError extends DomainError {}

export class EntityAlreadyExistsError extends DomainError {}

export const aggregateResultErrors = <T, E = Error>(
  results: DomainResult<T, E>[],
): DomainResult<void, DomainError> => {
  const errors = results
    .filter((result): result is DomainErr<E> => result.isError())
    .map((result) => result.error)

  if (errors.length > 0) {
    return error(new DomainError(errors.map(String).join('\n')))
  }

  return ok()
}

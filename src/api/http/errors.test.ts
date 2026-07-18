import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  HttpError,
  InternalServerError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  UnprocessableEntityError,
} from './errors.js'

type HttpErrorConstructor = new (message: string) => HttpError

const cases: Array<[HttpErrorConstructor, number, string]> = [
  [BadRequestError, 400, 'BadRequestError'],
  [UnauthorizedError, 401, 'UnauthorizedError'],
  [ForbiddenError, 403, 'ForbiddenError'],
  [NotFoundError, 404, 'NotFoundError'],
  [ConflictError, 409, 'ConflictError'],
  [UnprocessableEntityError, 422, 'UnprocessableEntityError'],
  [TooManyRequestsError, 429, 'TooManyRequestsError'],
  [InternalServerError, 500, 'InternalServerError'],
]

describe('HttpError hierarchy', () => {
  it.each(cases)(
    '%p exposes status %i and its own name',
    (ErrorConstructor, status, name) => {
      const err = new ErrorConstructor('something went wrong')

      expect(err).toBeInstanceOf(HttpError)
      expect(err).toBeInstanceOf(Error)
      expect(err.status).toBe(status)
      expect(err.name).toBe(name)
      expect(err.message).toBe('something went wrong')
    },
  )
})

import type { ZodType } from 'zod'

type ValueObjectConstructor<T extends ValueObject<unknown, unknown>> = {
  new (props: T extends ValueObject<infer D, unknown> ? D : never): T
  schema: ZodType<unknown>
}

type DomainOf<T> = T extends ValueObject<infer D, unknown> ? D : never
type PlainOf<T> = T extends ValueObject<unknown, infer P> ? P : never

const hasToPlain = (value: object): value is { toPlain(): unknown } =>
  'toPlain' in value &&
  typeof (value as { toPlain: unknown }).toPlain === 'function'

const deepEquals = (a: unknown, b: unknown): boolean => {
  if (a === b) {
    return true
  }
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => deepEquals(item, b[index]))
    )
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object'
  ) {
    const aEntries = a as Record<string, unknown>
    const bEntries = b as Record<string, unknown>
    const aKeys = Object.keys(aEntries)
    const bKeys = Object.keys(bEntries)
    return (
      aKeys.length === bKeys.length &&
      aKeys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(bEntries, key) &&
          deepEquals(aEntries[key], bEntries[key]),
      )
    )
  }
  return false
}

const domainToPlain = (value: unknown): unknown => {
  if (value instanceof Date) {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(domainToPlain)
  }
  if (value !== null && typeof value === 'object') {
    if (hasToPlain(value)) {
      return domainToPlain(value.toPlain())
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, domainToPlain(val)]),
    )
  }
  return value
}

export abstract class ValueObject<TDomain, TPlain> {
  protected readonly props: TDomain

  constructor(props: TDomain) {
    this.props = Object.freeze(props)
  }

  static schema: ZodType<unknown>

  static create<T extends ValueObject<unknown, unknown>>(
    this: ValueObjectConstructor<T>,
    plain: PlainOf<T>,
  ): T {
    const parsed = this.schema.parse(plain)
    return new this(parsed as DomainOf<T>)
  }

  static safeCreate<T extends ValueObject<unknown, unknown>>(
    this: ValueObjectConstructor<T>,
    plain: PlainOf<T>,
  ): T | undefined {
    const result = this.schema.safeParse(plain)
    if (!result.success) {
      return undefined
    }
    return new this(result.data as DomainOf<T>)
  }

  static fromPlain<T extends ValueObject<unknown, unknown>>(
    this: ValueObjectConstructor<T>,
    plain: PlainOf<T>,
  ): T {
    const parsed = this.schema.parse(plain)
    return new this(parsed as DomainOf<T>)
  }

  toPlain(): TPlain {
    return domainToPlain(this.props) as TPlain
  }

  protected get domain(): TDomain {
    return this.props
  }

  equals(other?: ValueObject<TDomain, TPlain>): boolean {
    if (!other) {
      return false
    }
    if (other === this) {
      return true
    }
    if (other.constructor !== this.constructor) {
      return false
    }
    return deepEquals(this.toPlain(), other.toPlain())
  }
}

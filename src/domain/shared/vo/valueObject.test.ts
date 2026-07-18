import { z } from 'zod'

import { ValueObject } from './valueObject.js'

type AgeProps = { value: number }

class Age extends ValueObject<AgeProps, AgeProps> {
  static override schema = z.object({ value: z.number().int().min(0) })

  get value(): number {
    return this.domain.value
  }
}

type PersonPlain = {
  name: string
  age: AgeProps
  tags: AgeProps[]
  createdAt: Date
}
type PersonDomain = {
  name: string
  age: Age
  tags: Age[]
  createdAt: Date
}

class Person extends ValueObject<PersonDomain, PersonPlain> {
  static of(plain: PersonPlain): Person {
    return new Person({
      name: plain.name,
      age: Age.create(plain.age),
      tags: plain.tags.map((tag) => Age.create(tag)),
      createdAt: plain.createdAt,
    })
  }
}

describe('ValueObject', () => {
  it('create() validates and builds the value object', () => {
    const age = Age.create({ value: 30 })

    expect(age).toBeInstanceOf(Age)
    expect(age.value).toBe(30)
  })

  it('create() throws when validation fails', () => {
    expect(() => Age.create({ value: -1 })).toThrow()
  })

  it('safeCreate() returns undefined on invalid input', () => {
    expect(Age.safeCreate({ value: -1 })).toBeUndefined()
  })

  it('safeCreate() returns the value object on valid input', () => {
    const age = Age.safeCreate({ value: 5 })

    expect(age).toBeInstanceOf(Age)
    expect(age?.value).toBe(5)
  })

  it('toPlain() returns the underlying props', () => {
    expect(Age.create({ value: 12 }).toPlain()).toEqual({ value: 12 })
  })

  it('toPlain() returns a detached copy, not the frozen internal props', () => {
    const age = Age.create({ value: 12 })
    const plain = age.toPlain()

    plain.value = 99

    expect(age.value).toBe(12)
  })

  it('toPlain() flattens nested value objects, arrays and preserves Dates', () => {
    const createdAt = new Date('2024-01-02T03:04:05.000Z')

    const person = Person.of({
      name: 'Ada',
      age: { value: 36 },
      tags: [{ value: 1 }, { value: 2 }],
      createdAt,
    })

    expect(person.toPlain()).toEqual({
      name: 'Ada',
      age: { value: 36 },
      tags: [{ value: 1 }, { value: 2 }],
      createdAt,
    })
    expect(person.toPlain().createdAt).toBeInstanceOf(Date)
  })

  it('equals() compares by value, not identity', () => {
    const a = Age.create({ value: 7 })
    const b = Age.create({ value: 7 })
    const c = Age.create({ value: 8 })

    expect(a.equals(b)).toBe(true)
    expect(a.equals(c)).toBe(false)
    expect(a.equals(undefined)).toBe(false)
  })

  it('equals() is independent of key insertion order', () => {
    const createdAt = new Date('2024-01-02T03:04:05.000Z')
    const first = Person.of({
      name: 'Ada',
      age: { value: 36 },
      tags: [{ value: 1 }],
      createdAt,
    })
    const second = Person.of({
      tags: [{ value: 1 }],
      createdAt,
      age: { value: 36 },
      name: 'Ada',
    } as never)

    expect(first.equals(second)).toBe(true)
  })

  it('equals() compares nested value objects, arrays and Dates by value', () => {
    const base = {
      name: 'Ada',
      age: { value: 36 },
      tags: [{ value: 1 }, { value: 2 }],
      createdAt: new Date('2024-01-02T03:04:05.000Z'),
    }
    const same = Person.of(base)
    const clone = Person.of({
      ...base,
      createdAt: new Date('2024-01-02T03:04:05.000Z'),
    })
    const differentDate = Person.of({
      ...base,
      createdAt: new Date('2024-01-02T03:04:06.000Z'),
    })
    const differentTags = Person.of({ ...base, tags: [{ value: 1 }] })

    expect(same.equals(clone)).toBe(true)
    expect(same.equals(differentDate)).toBe(false)
    expect(same.equals(differentTags)).toBe(false)
  })

  it('equals() treats distinct value-object types as unequal', () => {
    class OtherAge extends ValueObject<AgeProps, AgeProps> {
      static override schema = z.object({ value: z.number().int().min(0) })
    }

    const age = Age.create({ value: 7 })
    const other = OtherAge.create({ value: 7 })

    expect(age.equals(other as never)).toBe(false)
  })

  it('returns a fresh plain object on each call', () => {
    const age = Age.create({ value: 1 })

    expect(age.toPlain()).not.toBe(age.toPlain())
    expect(age.toPlain()).toEqual(age.toPlain())
  })
})

import { describe, expect, it } from 'vitest'

import { Aggregate } from './aggregate.js'

type CounterProps = { name: string; count: number }
type CounterPlain = { name: string; count: number }

class Counter extends Aggregate<CounterProps, CounterPlain> {
  static create(name: string): Counter {
    return new Counter({ name, count: 0 }, true)
  }

  static rehydrate(props: CounterProps): Counter {
    return new Counter(props, false)
  }

  increment(): void {
    this.props.count += 1
  }

  rename(name: string): void {
    this.props.name = name
  }

  toPlain(): CounterPlain {
    return { name: this.props.name, count: this.props.count }
  }
}

describe('Aggregate', () => {
  it('marks every key dirty when created new', () => {
    const counter = Counter.create('a')

    expect(counter.changes()).toEqual({ name: 'a', count: 0 })
  })

  it('starts clean when rehydrated', () => {
    const counter = Counter.rehydrate({ name: 'a', count: 3 })

    expect(counter.changes()).toEqual({})
  })

  it('tracks only mutated keys', () => {
    const counter = Counter.rehydrate({ name: 'a', count: 3 })

    counter.increment()

    expect(counter.changes()).toEqual({ count: 4 })
  })

  it('does not mark a key dirty when the value is unchanged', () => {
    const counter = Counter.rehydrate({ name: 'a', count: 3 })

    counter.rename('a')

    expect(counter.changes()).toEqual({})
  })

  it('accumulates multiple dirty keys', () => {
    const counter = Counter.rehydrate({ name: 'a', count: 3 })

    counter.increment()
    counter.rename('b')

    expect(counter.changes()).toEqual({ count: 4, name: 'b' })
  })
})

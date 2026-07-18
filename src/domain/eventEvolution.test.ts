import {
  DEFAULT_EVENT_VERSION,
  defineEventEvolution,
  defineEventEvolutions,
} from './eventEvolution.js'
import { EventUpcasterChain } from './eventUpcasting.js'
import { DomainError } from './shared/index.js'

describe('EventSchemaRegistry', () => {
  it('defaults an event with no evolutions to v1', () => {
    const registry = defineEventEvolutions([])

    expect(registry.currentVersionOf('Anything')).toBe(DEFAULT_EVENT_VERSION)
  })

  it('resolves the current version to the terminal of a linear chain', () => {
    const registry = defineEventEvolutions([
      defineEventEvolution({
        type: 'E',
        from: 'v1',
        to: 'v2',
        transform: (d) => d,
      }),
      defineEventEvolution({
        type: 'E',
        from: 'v2',
        to: 'v3',
        transform: (d) => d,
      }),
    ])

    expect(registry.currentVersionOf('E')).toBe('v3')
  })

  it('rejects a duplicate (type, from) pair', () => {
    expect(() =>
      defineEventEvolutions([
        defineEventEvolution({
          type: 'E',
          from: 'v1',
          to: 'v2',
          transform: (d) => d,
        }),
        defineEventEvolution({
          type: 'E',
          from: 'v1',
          to: 'v3',
          transform: (d) => d,
        }),
      ]),
    ).toThrow(DomainError)
  })

  it('rejects two evolutions converging on the same version', () => {
    expect(() =>
      defineEventEvolutions([
        defineEventEvolution({
          type: 'E',
          from: 'v1',
          to: 'v3',
          transform: (d) => d,
        }),
        defineEventEvolution({
          type: 'E',
          from: 'v2',
          to: 'v3',
          transform: (d) => d,
        }),
      ]),
    ).toThrow(DomainError)
  })

  it('rejects an evolution that does not advance the version', () => {
    expect(() =>
      defineEventEvolutions([
        defineEventEvolution({
          type: 'E',
          from: 'v1',
          to: 'v1',
          transform: (d) => d,
        }),
      ]),
    ).toThrow(DomainError)
  })

  it('registers every evolution as an upcaster step', () => {
    const registry = defineEventEvolutions([
      defineEventEvolution({
        type: 'E',
        from: 'v1',
        to: 'v2',
        transform: (d) => d,
      }),
      defineEventEvolution({
        type: 'E',
        from: 'v2',
        to: 'v3',
        transform: (d) => d,
      }),
    ])
    const chain = new EventUpcasterChain()

    registry.registerUpcasters(chain)

    expect(chain.registeredCount()).toBe(2)
  })
})

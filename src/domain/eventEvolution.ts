import type { EventUpcasterChain } from './eventUpcasting.js'
import { DomainError } from './shared/index.js'

export const DEFAULT_EVENT_VERSION = 'v1'

export type EventEvolution<
  TIn extends Record<string, unknown> = Record<string, unknown>,
  TOut extends Record<string, unknown> = Record<string, unknown>,
> = {
  type: string
  from: string
  to: string
  transform: (data: TIn) => TOut
}

export const defineEventEvolution = <
  TIn extends Record<string, unknown>,
  TOut extends Record<string, unknown>,
>(
  evolution: EventEvolution<TIn, TOut>,
): EventEvolution<TIn, TOut> => evolution

export class EventSchemaRegistry {
  private readonly currentVersions = new Map<string, string>()
  private readonly evolutions: ReadonlyArray<EventEvolution>

  constructor(evolutions: ReadonlyArray<EventEvolution>) {
    this.evolutions = evolutions
    const fromsByType = new Map<string, Set<string>>()
    const toCountsByType = new Map<string, Map<string, number>>()

    for (const evolution of evolutions) {
      if (evolution.from === evolution.to) {
        throw new DomainError(
          `Evolution for "${evolution.type}" has from === to ("${evolution.from}"). Each evolution must advance the version.`,
        )
      }

      let froms = fromsByType.get(evolution.type)
      if (!froms) {
        froms = new Set<string>()
        fromsByType.set(evolution.type, froms)
      }
      if (froms.has(evolution.from)) {
        throw new DomainError(
          `Duplicate evolution for "${evolution.type}@${evolution.from}". Each (type, from) pair must appear at most once.`,
        )
      }
      froms.add(evolution.from)

      let toCounts = toCountsByType.get(evolution.type)
      if (!toCounts) {
        toCounts = new Map<string, number>()
        toCountsByType.set(evolution.type, toCounts)
      }
      toCounts.set(evolution.to, (toCounts.get(evolution.to) ?? 0) + 1)
    }

    for (const [type, toCounts] of toCountsByType) {
      for (const [to, count] of toCounts) {
        if (count > 1) {
          throw new DomainError(
            `Multiple evolutions converge to "${to}" for "${type}". Each version must be the target of at most one evolution.`,
          )
        }
      }

      const froms = fromsByType.get(type) ?? new Set<string>()
      const terminals = [...toCounts.keys()].filter((to) => !froms.has(to))

      if (terminals.length > 1) {
        throw new DomainError(
          `Ambiguous current version for "${type}": multiple terminal versions [${terminals.join(
            ', ',
          )}]. Each event type must form a single linear chain.`,
        )
      }

      const terminal = terminals[0]
      if (terminal === undefined) {
        const versions = [...new Set([...froms, ...toCounts.keys()])].join(', ')
        throw new DomainError(
          `Cycle detected in evolution chain for "${type}": no terminal version among [${versions}].`,
        )
      }

      this.currentVersions.set(type, terminal)
    }
  }

  currentVersionOf(eventType: string): string {
    return this.currentVersions.get(eventType) ?? DEFAULT_EVENT_VERSION
  }

  registerUpcasters(chain: EventUpcasterChain): void {
    for (const evolution of this.evolutions) {
      chain.registerStep(
        evolution.type,
        evolution.from,
        evolution.to,
        evolution.transform,
      )
    }
  }
}

export const defineEventEvolutions = (
  evolutions: ReadonlyArray<EventEvolution>,
): EventSchemaRegistry => new EventSchemaRegistry(evolutions)

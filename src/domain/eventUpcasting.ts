import type { EventMetadata } from './event.js'
import { DomainError } from './shared/index.js'

export type StoredEvent = Readonly<{
  type: string
  data: Record<string, unknown>
  metadata: EventMetadata
}>

export type Upcaster = (event: StoredEvent) => StoredEvent

const versionKey = (type: string, version: string): string =>
  `${type}@${version}`

export class EventUpcasterChain {
  private readonly byType = new Map<string, Map<string, Upcaster>>()
  private size = 0

  register(type: string, fromVersion: string, upcaster: Upcaster): this {
    let byVersion = this.byType.get(type)
    if (!byVersion) {
      byVersion = new Map<string, Upcaster>()
      this.byType.set(type, byVersion)
    } else if (byVersion.has(fromVersion)) {
      throw new DomainError(
        `Upcaster already registered for ${type}@${fromVersion}`,
      )
    }
    byVersion.set(fromVersion, upcaster)
    this.size++
    return this
  }

  registerStep<
    TIn extends Record<string, unknown> = Record<string, unknown>,
    TOut extends Record<string, unknown> = Record<string, unknown>,
  >(
    type: string,
    fromVersion: string,
    toVersion: string,
    transform: (data: TIn) => TOut,
  ): this {
    if (fromVersion === toVersion) {
      throw new DomainError(
        `registerStep requires fromVersion ("${fromVersion}") to differ from toVersion ("${toVersion}") for ${type}`,
      )
    }
    return this.register(type, fromVersion, (event) => ({
      type: event.type,
      data: transform(event.data as TIn),
      metadata: { ...event.metadata, version: toVersion },
    }))
  }

  upcast(event: StoredEvent): StoredEvent {
    if (this.size === 0) {
      return event
    }
    const initialByVersion = this.byType.get(event.type)
    if (!initialByVersion || !initialByVersion.has(event.metadata.version)) {
      return event
    }

    const visited = new Set<string>()
    let current = event

    for (;;) {
      const currentKey = versionKey(current.type, current.metadata.version)
      if (visited.has(currentKey)) {
        const path = [...visited, currentKey].join(' -> ')
        throw new DomainError(
          `Cycle detected in upcaster chain (eventId=${event.metadata.eventId}): ${path}`,
        )
      }
      visited.add(currentKey)

      const byVersion = this.byType.get(current.type)
      const upcaster = byVersion?.get(current.metadata.version)
      if (!upcaster) {
        return current
      }

      const next = upcaster(current)
      if (next.type !== current.type) {
        throw new DomainError(
          `Upcaster for ${current.type}@${current.metadata.version} changed event type to "${next.type}". Type changes are not supported because subscriptions filter by type before upcasting.`,
        )
      }
      if (next.metadata.version === current.metadata.version) {
        throw new DomainError(
          `Upcaster for ${current.type}@${current.metadata.version} did not advance the version. Each upcaster must produce a different version.`,
        )
      }
      current = next
    }
  }

  registeredCount(): number {
    return this.size
  }
}

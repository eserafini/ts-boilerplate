export type EventFilter = { regex: RegExp } | { prefixes: string[] }

export type SubscriptionStart = 'start' | 'end'

export const matchesEventFilter = (
  eventType: string,
  filter: EventFilter,
): boolean =>
  'regex' in filter
    ? filter.regex.test(eventType)
    : filter.prefixes.some((prefix) => eventType.startsWith(prefix))

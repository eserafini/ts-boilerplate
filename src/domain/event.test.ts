import { CausationId, type Event, PerformedBy } from './event.js'
import { DomainError } from './shared/index.js'

const makeEvent = (): Event => ({
  type: 'ThingHappened',
  data: {},
  kind: 'Event',
  metadata: {
    eventId: 'evt-1',
    eventType: 'ThingHappened',
    aggregateId: 'agg-1',
    aggregateType: 'Thing',
    version: 'v1',
    occurredAt: new Date(),
  },
})

describe('CausationId', () => {
  it('wraps a raw string', () => {
    expect(new CausationId('cause-1').toString()).toBe('cause-1')
  })

  it('byEvent() encodes the source event type and id', () => {
    const causation = CausationId.byEvent(makeEvent())

    expect(causation.toString()).toBe('Event:ThingHappened:evt-1')
  })
})

describe('PerformedBy', () => {
  it('user() prefixes the user id', () => {
    expect(PerformedBy.user('u-1').toString()).toBe('User:u-1')
  })

  it('user() rejects an empty id', () => {
    expect(() => PerformedBy.user('')).toThrow(DomainError)
  })

  it('user() rejects an overly long id', () => {
    expect(() => PerformedBy.user('x'.repeat(201))).toThrow(DomainError)
  })

  it('system() is a fixed marker', () => {
    expect(PerformedBy.system().toString()).toBe('System')
  })

  describe('fromPlain', () => {
    it('rebuilds a user actor', () => {
      expect(
        PerformedBy.fromPlain({ type: 'User', userId: 'u-9' }).toString(),
      ).toBe('User:u-9')
    })

    it('throws when a user actor has no id', () => {
      expect(() => PerformedBy.fromPlain({ type: 'User' })).toThrow(DomainError)
    })

    it('rebuilds a system actor', () => {
      expect(PerformedBy.fromPlain({ type: 'System' }).toString()).toBe(
        'System',
      )
    })
  })
})

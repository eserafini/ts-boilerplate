import { eventEvolutions, eventUpcasterChain } from './eventEvolutions.js'

describe('eventEvolutions', () => {
  it('defaults an unversioned event type to v1', () => {
    expect(eventEvolutions.currentVersionOf('AnythingHappened')).toBe('v1')
  })

  it('starts with an empty upcaster chain until an event evolves', () => {
    expect(eventUpcasterChain.registeredCount()).toBe(0)
  })
})

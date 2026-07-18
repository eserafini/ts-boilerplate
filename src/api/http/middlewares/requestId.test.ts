import type { NextFunction, Request, Response } from 'express'

import { REQUEST_ID_HEADER, requestIdMiddleware } from './requestId.js'

const invoke = (incoming?: string) => {
  const headers: Record<string, string | undefined> = {}
  if (incoming !== undefined) {
    headers[REQUEST_ID_HEADER] = incoming
  }
  const setHeader = vi.fn()
  const req = {
    headers,
    header: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request
  const res = { setHeader } as unknown as Response
  const next = vi.fn() as unknown as NextFunction

  requestIdMiddleware()(req, res, next)

  return {
    assigned: req.headers[REQUEST_ID_HEADER] as string,
    echoed: setHeader.mock.calls[0],
    next,
  }
}

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('requestIdMiddleware', () => {
  it('mints a UUID when no request id is present', () => {
    const { assigned, echoed, next } = invoke()

    expect(assigned).toMatch(UUID_V4)
    expect(echoed).toEqual([REQUEST_ID_HEADER, assigned])
    expect(next).toHaveBeenCalledOnce()
  })

  it('reuses a valid inbound request id', () => {
    const { assigned, echoed } = invoke('trace-abc_123')

    expect(assigned).toBe('trace-abc_123')
    expect(echoed).toEqual([REQUEST_ID_HEADER, 'trace-abc_123'])
  })

  it('rejects an invalid inbound request id and mints a fresh one', () => {
    const { assigned } = invoke('has spaces and !!!')

    expect(assigned).toMatch(UUID_V4)
  })

  it('rejects an over-long inbound request id', () => {
    const { assigned } = invoke('a'.repeat(129))

    expect(assigned).toMatch(UUID_V4)
  })
})

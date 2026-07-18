import express, { type Express } from 'express'
import request from 'supertest'

import { FakeInvoiceRepository } from '../../../application/billing/invoiceRepository.fake.js'
import { InvoiceService } from '../../../application/billing/invoiceService.js'
import type { Logger } from '../../../domain/shared/index.js'
import { createErrorMiddleware } from '../middlewares/error.js'
import { createInvoiceRouter } from './invoiceRouter.js'

const noopLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
}

const makeApp = (): Express => {
  const service = new InvoiceService(new FakeInvoiceRepository())
  const app = express()
  app.use(express.json())
  app.use(createInvoiceRouter(service))
  app.use(createErrorMiddleware(noopLogger))
  return app
}

describe('invoiceRouter', () => {
  it('creates an invoice from a valid body', async () => {
    const res = await request(makeApp())
      .post('/invoices')
      .send({ id: 'inv-1', amountCents: 1200 })

    expect(res.status).toBe(201)
    expect(res.body).toEqual({ id: 'inv-1' })
  })

  it('rejects an invalid body with 400 via the error middleware', async () => {
    const res = await request(makeApp())
      .post('/invoices')
      .send({ id: '', amountCents: -1 })

    expect(res.status).toBe(400)
    expect(res.body.code).toBe('invalid_request_payload')
  })

  it('maps a domain rule violation (double payment) to 422', async () => {
    const app = makeApp()
    await request(app).post('/invoices').send({ id: 'inv-1', amountCents: 500 })
    await request(app).post('/invoices/inv-1/payments')

    const res = await request(app).post('/invoices/inv-1/payments')

    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Invoice already paid')
  })

  it('pays an existing invoice', async () => {
    const app = makeApp()
    await request(app).post('/invoices').send({ id: 'inv-1', amountCents: 500 })

    const res = await request(app).post('/invoices/inv-1/payments')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ id: 'inv-1', status: 'paid' })
  })

  it('returns 404 when paying a missing invoice', async () => {
    const res = await request(makeApp()).post('/invoices/missing/payments')

    expect(res.status).toBe(404)
  })
})

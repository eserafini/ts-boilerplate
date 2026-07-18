import { Router } from 'express'
import { z } from 'zod'

import type { InvoiceService } from '../../../application/billing/invoiceService.js'

const issueInvoiceSchema = z.object({
  id: z.string().min(1),
  amountCents: z.number().int().positive(),
})

export const createInvoiceRouter = (service: InvoiceService): Router => {
  const router = Router()

  router.post('/invoices', async (req, res, next) => {
    try {
      const body = issueInvoiceSchema.parse(req.body)
      const created = await service.issue(body)
      res.status(201).json(created)
    } catch (err) {
      next(err)
    }
  })

  router.post('/invoices/:id/payments', async (req, res, next) => {
    try {
      await service.pay(req.params.id)
      res.status(200).json({ id: req.params.id, status: 'paid' })
    } catch (err) {
      next(err)
    }
  })

  return router
}

import type { Event } from '../event.js'

export type InvoiceIssued = Event<
  'InvoiceIssued',
  { id: string; amountCents: number }
>

export type InvoicePaid = Event<'InvoicePaid', { paidAt: string }>

export type InvoiceEvent = InvoiceIssued | InvoicePaid

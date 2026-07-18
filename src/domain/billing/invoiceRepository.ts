import type { EventSourcedAggregateRepository } from '../contracts.js'
import type { Invoice } from './invoice.js'

export type InvoiceSummary = {
  id: string
  amountCents: number
  paid: boolean
}

export interface InvoiceRepository extends EventSourcedAggregateRepository<Invoice> {
  /** Read-model lookup served from the Postgres projection. */
  findSummaryById(id: string): Promise<InvoiceSummary | null>
}

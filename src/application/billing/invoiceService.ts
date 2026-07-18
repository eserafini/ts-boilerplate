import { Invoice } from '../../domain/billing/invoice.js'
import type {
  InvoiceRepository,
  InvoiceSummary,
} from '../../domain/billing/invoiceRepository.js'

export type IssueInvoiceInput = { id: string; amountCents: number }

/**
 * Orchestrates the billing use cases: load through the repository, drive the
 * aggregate, then save. Invariants live in `Invoice`; a failed `DomainResult`
 * surfaces as a thrown `DomainError` for the HTTP error middleware to map.
 */
export class InvoiceService {
  constructor(private readonly invoices: InvoiceRepository) {}

  async issue(input: IssueInvoiceInput): Promise<{ id: string }> {
    const result = Invoice.issue(input)
    if (result.isError()) {
      throw result.error
    }
    await this.invoices.save(result.value)
    return { id: input.id }
  }

  async pay(id: string): Promise<void> {
    await this.invoices.operate(id, async (invoice) => invoice.pay())
  }

  async summary(id: string): Promise<InvoiceSummary | null> {
    return this.invoices.findSummaryById(id)
  }
}

import type { InvoiceEvent } from '../../../domain/billing/events.js'
import { Invoice, type InvoiceState } from '../../../domain/billing/invoice.js'
import type {
  InvoiceRepository,
  InvoiceSummary,
} from '../../../domain/billing/invoiceRepository.js'
import type { DomainEventPublisher } from '../../../domain/eventBus.js'
import type { EventStore } from '../eventstore.js'
import type { ReadModelDb } from '../readModel.js'
import { AbstractEventStoreRepository } from './abstractEventStoreRepository.js'

type InvoiceSummaryRow = {
  id: string
  amount_cents: number
  paid: boolean
}

export class EventstoreInvoiceRepository
  extends AbstractEventStoreRepository<InvoiceState, InvoiceEvent, Invoice>
  implements InvoiceRepository
{
  constructor(
    eventStore: EventStore,
    private readonly readModel?: ReadModelDb,
    publisher?: DomainEventPublisher,
  ) {
    super(Invoice, eventStore, publisher)
  }

  async findSummaryById(id: string): Promise<InvoiceSummary | null> {
    if (!this.readModel) {
      return null
    }
    const { rows } = await this.readModel.query<InvoiceSummaryRow>(
      'SELECT id, amount_cents, paid FROM invoices_read_model WHERE id = $1',
      [id],
    )
    const row = rows[0]
    if (!row) {
      return null
    }
    return { id: row.id, amountCents: row.amount_cents, paid: row.paid }
  }
}

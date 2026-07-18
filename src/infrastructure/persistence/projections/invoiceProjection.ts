import type { EventFilter } from '../../../application/subscription.js'
import type {
  InvoiceIssued,
  InvoicePaid,
} from '../../../domain/billing/events.js'
import type { Projection } from '../projection.js'
import type { ReadModelDb } from '../readModel.js'
import type { EventEnvelope } from '../subscription/subscription.js'

/**
 * Builds the `invoices_read_model` table from the billing event stream. Both
 * writes are idempotent (insert `ON CONFLICT DO NOTHING`, and a set-to-`true`
 * update), so replaying an event or redelivering it never corrupts the model.
 */
export class InvoiceProjection implements Projection {
  readonly name = 'invoices-read-model'
  readonly interestedIn: EventFilter = { prefixes: ['Invoice'] }

  constructor(private readonly readModel: ReadModelDb) {}

  async project(envelope: EventEnvelope): Promise<void> {
    const { event } = envelope
    switch (event.type) {
      case 'InvoiceIssued': {
        const data = event.data as InvoiceIssued['data']
        await this.readModel.query(
          `INSERT INTO invoices_read_model (id, amount_cents, paid)
           VALUES ($1, $2, false)
           ON CONFLICT (id) DO NOTHING`,
          [data.id, data.amountCents],
        )
        return
      }
      case 'InvoicePaid': {
        const data = event.data as InvoicePaid['data']
        await this.readModel.query(
          `UPDATE invoices_read_model
           SET paid = true, paid_at = $2
           WHERE id = $1`,
          [event.metadata.aggregateId, data.paidAt],
        )
        return
      }
      default:
        return
    }
  }
}

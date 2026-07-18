import type { InvoiceEvent } from '../../domain/billing/events.js'
import { Invoice } from '../../domain/billing/invoice.js'
import type {
  InvoiceRepository,
  InvoiceSummary,
} from '../../domain/billing/invoiceRepository.js'
import {
  type DomainResult,
  EntityNotFoundError,
} from '../../domain/shared/index.js'

/**
 * In-memory `InvoiceRepository` for unit tests: keeps the application/api layers
 * testable without wiring the KurrentDB/Postgres adapters. Excluded from the
 * production build.
 */
export class FakeInvoiceRepository implements InvoiceRepository {
  private readonly streams = new Map<string, InvoiceEvent[]>()

  async save(aggregate: Invoice): Promise<void> {
    const events = aggregate.pullUncommittedEvents()
    if (events.length === 0) {
      return
    }
    const existing = this.streams.get(aggregate.aggregateId()) ?? []
    this.streams.set(aggregate.aggregateId(), [...existing, ...events])
    aggregate.markEventsCommitted(events.length)
  }

  async saveMany(aggregates: Invoice[]): Promise<void> {
    for (const aggregate of aggregates) {
      await this.save(aggregate)
    }
  }

  async findById(id: string): Promise<Invoice | null> {
    const events = this.streams.get(id)
    if (!events || events.length === 0) {
      return null
    }
    return new Invoice({ aggregateId: id }).rehydrate(events)
  }

  async operate(
    id: string,
    operation: (
      aggregate: Invoice,
    ) => Promise<DomainResult<Invoice, Error> | void>,
  ): Promise<void> {
    const aggregate = await this.findById(id)
    if (!aggregate) {
      throw new EntityNotFoundError(`Invoice of id ${id} not found`)
    }
    const result = await operation(aggregate)
    if (result && result.isError()) {
      throw result.error
    }
    await this.save(aggregate)
  }

  async findSummaryById(id: string): Promise<InvoiceSummary | null> {
    const aggregate = await this.findById(id)
    if (!aggregate) {
      return null
    }
    return {
      id,
      amountCents: aggregate.amountCents(),
      paid: aggregate.isPaid(),
    }
  }
}

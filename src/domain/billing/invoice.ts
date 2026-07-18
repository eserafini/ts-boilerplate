import { EventSourcedAggregate } from '../eventSourcedAggregate.js'
import { DomainError, type DomainResult, error, ok } from '../shared/index.js'
import type { InvoiceEvent } from './events.js'

export type InvoiceState = { id: string; amountCents: number; paid: boolean }

export class Invoice extends EventSourcedAggregate<InvoiceState, InvoiceEvent> {
  static issue(params: {
    id: string
    amountCents: number
  }): DomainResult<Invoice> {
    if (params.amountCents <= 0) {
      return error(new DomainError('Invoice amount must be positive'))
    }
    const invoice = new Invoice({ aggregateId: params.id })
    invoice.recordThat('InvoiceIssued', params)
    return ok(invoice)
  }

  pay(): DomainResult<Invoice> {
    if (this.state.paid) {
      return error(new DomainError('Invoice already paid'))
    }
    this.recordThat('InvoicePaid', { paidAt: new Date().toISOString() })
    return ok(this)
  }

  isPaid(): boolean {
    return this.state.paid
  }

  amountCents(): number {
    return this.state.amountCents
  }

  protected override apply(event: InvoiceEvent): void {
    switch (event.type) {
      case 'InvoiceIssued':
        this.state = {
          id: event.data.id,
          amountCents: event.data.amountCents,
          paid: false,
        }
        break
      case 'InvoicePaid':
        this.state = { ...this.state, paid: true }
        break
    }
  }
}

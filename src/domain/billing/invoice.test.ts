import { DomainError } from '../shared/index.js'
import type { InvoiceEvent } from './events.js'
import { Invoice } from './invoice.js'

describe('Invoice', () => {
  it('issues an invoice and records InvoiceIssued', () => {
    const result = Invoice.issue({ id: 'inv-1', amountCents: 1200 })

    expect(result.isOk()).toBe(true)
    if (!result.isOk()) return

    const [event] = result.value.pullUncommittedEvents()
    expect(event?.type).toBe('InvoiceIssued')
    expect(event?.data).toEqual({ id: 'inv-1', amountCents: 1200 })
    expect(result.value.isPaid()).toBe(false)
  })

  it('rejects a non-positive amount without recording an event', () => {
    const result = Invoice.issue({ id: 'inv-1', amountCents: 0 })

    expect(result.isError()).toBe(true)
    if (!result.isError()) return
    expect(result.error).toBeInstanceOf(DomainError)
    expect(result.error.message).toBe('Invoice amount must be positive')
  })

  it('pays an issued invoice', () => {
    const result = Invoice.issue({ id: 'inv-1', amountCents: 500 })
    if (!result.isOk()) throw new Error('expected issue to succeed')
    const invoice = result.value
    invoice.pullUncommittedEvents()

    expect(invoice.pay().isOk()).toBe(true)
    expect(invoice.isPaid()).toBe(true)
    const [event] = invoice.pullUncommittedEvents()
    expect(event?.type).toBe('InvoicePaid')
  })

  it('rejects paying an already-paid invoice', () => {
    const result = Invoice.issue({ id: 'inv-1', amountCents: 500 })
    if (!result.isOk()) throw new Error('expected issue to succeed')
    const invoice = result.value
    invoice.pay()

    const second = invoice.pay()
    expect(second.isError()).toBe(true)
    if (!second.isError()) return
    expect(second.error.message).toBe('Invoice already paid')
  })

  it('rehydrates paid state from its event history', () => {
    const source = Invoice.issue({ id: 'inv-1', amountCents: 900 })
    if (!source.isOk()) throw new Error('expected issue to succeed')
    source.value.pay()
    const history = source.value.pullUncommittedEvents() as InvoiceEvent[]

    const rebuilt = new Invoice({ aggregateId: 'inv-1' }).rehydrate(history)

    expect(rebuilt.isPaid()).toBe(true)
    expect(rebuilt.revision()).toBe(BigInt(1))
  })
})

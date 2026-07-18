import { DomainError, EntityNotFoundError } from '../../domain/shared/index.js'
import { FakeInvoiceRepository } from './invoiceRepository.fake.js'
import { InvoiceService } from './invoiceService.js'

describe('InvoiceService', () => {
  it('issues an invoice and persists its events', async () => {
    const repo = new FakeInvoiceRepository()
    const service = new InvoiceService(repo)

    const { id } = await service.issue({ id: 'inv-1', amountCents: 1000 })

    expect(id).toBe('inv-1')
    expect(await repo.findById('inv-1')).not.toBeNull()
  })

  it('rejects an invalid amount with a DomainError', async () => {
    const service = new InvoiceService(new FakeInvoiceRepository())

    await expect(
      service.issue({ id: 'inv-1', amountCents: -5 }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('pays an issued invoice', async () => {
    const repo = new FakeInvoiceRepository()
    const service = new InvoiceService(repo)
    await service.issue({ id: 'inv-1', amountCents: 1000 })

    await service.pay('inv-1')

    expect((await repo.findById('inv-1'))?.isPaid()).toBe(true)
  })

  it('throws when paying a missing invoice', async () => {
    const service = new InvoiceService(new FakeInvoiceRepository())

    await expect(service.pay('missing')).rejects.toBeInstanceOf(
      EntityNotFoundError,
    )
  })

  it('rejects paying an already-paid invoice', async () => {
    const service = new InvoiceService(new FakeInvoiceRepository())
    await service.issue({ id: 'inv-1', amountCents: 1000 })
    await service.pay('inv-1')

    await expect(service.pay('inv-1')).rejects.toThrow('Invoice already paid')
  })

  it('serves an invoice summary from the read model', async () => {
    const service = new InvoiceService(new FakeInvoiceRepository())
    await service.issue({ id: 'inv-1', amountCents: 1000 })

    expect(await service.summary('inv-1')).toEqual({
      id: 'inv-1',
      amountCents: 1000,
      paid: false,
    })
    expect(await service.summary('missing')).toBeNull()
  })
})

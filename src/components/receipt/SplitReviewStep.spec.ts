import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  createFromReviewedReceipt,
  joinSharedBill,
  recordSharedBillExpense,
} from '@/api/generated/bill-controller/bill-controller'
import { selectItems } from '@/api/generated/guest-bill-controller/guest-bill-controller'
import { addSplitGroupBill, getSplitGroup } from '@/api/generated/split-group-controller/split-group-controller'
import type { ReceiptExtractionResponse } from '@/types'
import SplitReviewStep from './SplitReviewStep.vue'

vi.mock('@/lib/driveReceipts', () => ({ saveReceiptPhoto: vi.fn().mockResolvedValue('off'), noteMissedPhoto: vi.fn() }))
vi.mock('@/api/generated/bill-controller/bill-controller', () => ({
  createFromReviewedReceipt: vi.fn(), joinSharedBill: vi.fn(), recordSharedBillExpense: vi.fn(),
}))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => ({ selectItems: vi.fn() }))
vi.mock('@/api/generated/split-group-controller/split-group-controller', () => ({ addSplitGroupBill: vi.fn(), getSplitGroup: vi.fn() }))

// The sample receipt given to testers: four lines, 10% service charge, no tax.
const line = (name: string, qty: string, unitPrice: string, total: string) => ({ name, qty, unitPrice, lineTotal: total })
const scan = {
  extractionId: 'extraction-1',
  confidence: 'high',
  extractedData: {
    merchantName: 'Restoran Contoh', currency: 'MYR', subtotal: '57.0000', serviceCharge: '5.7000', total: '62.7000', fieldsNeedingReview: [],
    lineItems: [
      line('Nasi Goreng Kampung', '1.0000', '14.0000', '14.0000'),
      line('Mee Goreng Mamak', '1.0000', '13.0000', '13.0000'),
      line('Sotong Goreng', '1.0000', '18.0000', '18.0000'),
      line('Teh Ais', '3.0000', '4.0000', '12.0000'),
    ],
  },
} as unknown as ReceiptExtractionResponse
const saved = (id: string, name: string, quantity: string, unitPrice: string) => ({ id, name, quantity, unitPrice })

const mountWithScan = (groupId?: string) =>
  mount(SplitReviewStep, { props: { extraction: scan, photo: new File(['x'], 'receipt.jpg'), groupId } })
const total = (wrapper: ReturnType<typeof mountWithScan>) =>
  wrapper.findAll('label').find((label) => label.text() === 'Total paid')!.get('input')

beforeEach(() => {
  vi.clearAllMocks()
  // Saved items can come back in any order.
  vi.mocked(createFromReviewedReceipt).mockResolvedValue({ data: {
    id: 'bill-1', shareToken: 'share-1',
    items: [saved('tea', 'Teh Ais', '3.0000', '4.0000'), saved('rice', 'Nasi Goreng Kampung', '1.0000', '14.0000'), saved('mee', 'Mee Goreng Mamak', '1.0000', '13.0000')],
  } } as never)
  vi.mocked(joinSharedBill).mockResolvedValue({ data: { participantToken: 'me', summary: { allocationVersion: 4 } } } as never)
  vi.mocked(getSplitGroup).mockResolvedValue({ data: { currency: 'MYR' } } as never)
})

it('lists the scanned items like an expense does, and opens one to edit', async () => {
  const wrapper = mountWithScan()
  expect(wrapper.findAll('li')).toHaveLength(4)
  expect(wrapper.findAll('li')[3]!.text()).toContain('3 × RM 4.00')
  expect(wrapper.findAll('li')[3]!.text()).toContain('RM 12.00')
  expect(wrapper.find('.receipt-warning').exists()).toBe(false)
  expect(wrapper.find('[aria-label="Item 4 name"]').exists()).toBe(false)

  await wrapper.get('[aria-label="Edit Teh Ais"]').trigger('click')
  expect((wrapper.get('[aria-label="Item 4 quantity"]').element as HTMLInputElement).value).toBe('3')
  await wrapper.get('[aria-label="Item 4 price each"]').setValue('4.50')
  await wrapper.findAll('button').find((button) => button.text() === 'Done')!.trigger('click')
  expect(wrapper.findAll('li')[3]!.text()).toContain('RM 13.50')
  expect(wrapper.get('.receipt-warning').text()).toContain('RM 64.20')
})

it('keeps an item open while something in it is missing', async () => {
  const wrapper = mountWithScan()
  await wrapper.get('[aria-label="Edit Teh Ais"]').trigger('click')
  await wrapper.get('[aria-label="Item 4 price each"]').setValue('')
  await wrapper.findAll('button').find((button) => button.text() === 'Done')!.trigger('click')
  expect(wrapper.find('[aria-label="Item 4 price each"]').exists()).toBe(true)
})

it('claims what the owner ticked and adds their part to their expenses', async () => {
  const wrapper = mountWithScan()
  await wrapper.get('[aria-label="I had this: Nasi Goreng Kampung"]').setValue(true)
  await wrapper.get('[aria-label="I had this: Teh Ais"]').setValue(true)
  // One of the three to begin with, then one more.
  await wrapper.get('[aria-label="More: Teh Ais you had"]').trigger('click')
  await wrapper.get('form').trigger('submit')
  await flushPromises()

  expect(createFromReviewedReceipt).toHaveBeenCalledWith(expect.objectContaining({
    subtotal: '57.00', tax: '0.00', serviceCharge: '5.70', total: '62.70',
  }))
  expect(vi.mocked(createFromReviewedReceipt).mock.calls[0]![0]).toMatchObject({ items: { 0: { name: 'Nasi Goreng Kampung', quantity: '1', unitPrice: '14.00' } } })
  expect(selectItems).toHaveBeenCalledWith('share-1', {
    participantToken: 'me', itemIds: ['rice', 'tea'], quantities: { tea: '2' }, expectedAllocationVersion: 4,
  })
  expect(recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'me', fxRate: undefined })
  expect(wrapper.emitted('created')![0]![0]).toMatchObject({ id: 'bill-1' })
})

it('makes the split without claiming anything when nothing is ticked', async () => {
  const wrapper = mountWithScan()
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(joinSharedBill).not.toHaveBeenCalled()
  expect(wrapper.emitted('created')).toHaveLength(1)
})

it('still opens the new split when claiming fails, so it is not made twice', async () => {
  vi.mocked(joinSharedBill).mockRejectedValue(new Error('offline'))
  const wrapper = mountWithScan()
  await wrapper.get('[aria-label="I had this: Teh Ais"]').setValue(true)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.emitted('created')![0]![0]).toMatchObject({ id: 'bill-1' })
})

it('offers a new total when an added item changes the sum', async () => {
  const wrapper = mountWithScan()
  await wrapper.findAll('button').find((button) => button.text() === 'Add an item')!.trigger('click')
  await wrapper.get('[aria-label="Item 5 name"]').setValue('Roti Canai')
  await wrapper.get('[aria-label="Item 5 price each"]').setValue('2.50')
  // Still open: filling in the last field must not fold it away while the person types.
  expect(wrapper.find('[aria-label="Item 5 name"]').exists()).toBe(true)
  await wrapper.get('.receipt-warning button').trigger('click')
  expect((total(wrapper).element as HTMLInputElement).value).toBe('65.20')
  expect(wrapper.find('.receipt-warning').exists()).toBe(false)
})

it('adds the split to the group it was opened from', async () => {
  const wrapper = mountWithScan('group-1')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(addSplitGroupBill).toHaveBeenCalledWith('group-1', { billId: 'bill-1' })
})

it("uses the group's currency and rate, and says so when the receipt looks like another one", async () => {
  vi.mocked(getSplitGroup).mockResolvedValue({ data: { currency: 'THB', fxRate: '0.130000' } } as never)
  const wrapper = mountWithScan('group-1')
  await flushPromises()
  expect(wrapper.get('.currency-value').attributes('disabled')).toBeDefined()
  expect(wrapper.text()).toContain('This group is in THB, but the receipt looks like MYR')

  await wrapper.get('[aria-label="I had this: Teh Ais"]').setValue(true)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(createFromReviewedReceipt).toHaveBeenCalledWith(expect.objectContaining({ currency: 'THB' }))
  expect(recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'me', fxRate: '0.13' })
})

it("does not make a split until it knows the group's currency", async () => {
  vi.mocked(getSplitGroup).mockRejectedValue(new Error('offline'))
  const wrapper = mountWithScan('group-1')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(createFromReviewedReceipt).not.toHaveBeenCalled()
  expect(wrapper.find('[role="alert"]').exists()).toBe(true)
})

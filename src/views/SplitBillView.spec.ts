import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  createFromReviewedReceipt,
  joinSharedBill,
  recordSharedBillExpense,
} from '@/api/generated/bill-controller/bill-controller'
import { selectItems } from '@/api/generated/guest-bill-controller/guest-bill-controller'
import { useReceiptStore } from '@/stores/receipt'
import type { ReceiptExtractionResponse } from '@/types'
import SplitBillView from './SplitBillView.vue'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push }) }))
vi.mock('@/lib/driveReceipts', () => ({ saveReceiptPhoto: vi.fn().mockResolvedValue('off'), noteMissedPhoto: vi.fn() }))
vi.mock('@/api/generated/bill-controller/bill-controller', () => ({
  createFromReviewedReceipt: vi.fn(), createFromTransaction: vi.fn(), joinSharedBill: vi.fn(), recordSharedBillExpense: vi.fn(),
}))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => ({ selectItems: vi.fn() }))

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

function mountWithScan() {
  useReceiptStore().scanToSplit = { extraction: scan, photo: new File(['x'], 'receipt.jpg') }
  return mount(SplitBillView, { global: { stubs: { PageHeader: true, BillUploadCard: true } } })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  // Saved items can come back in any order.
  vi.mocked(createFromReviewedReceipt).mockResolvedValue({ data: {
    id: 'bill-1', shareToken: 'share-1',
    items: [saved('tea', 'Teh Ais', '3.0000', '4.0000'), saved('rice', 'Nasi Goreng Kampung', '1.0000', '14.0000'), saved('mee', 'Mee Goreng Mamak', '1.0000', '13.0000')],
  } } as never)
  vi.mocked(joinSharedBill).mockResolvedValue({ data: { participantToken: 'me', summary: { allocationVersion: 4 } } } as never)
})

it('shows a scan from the + button ready to edit, adding up to what the receipt says', () => {
  const wrapper = mountWithScan()
  expect((wrapper.get('[aria-label="Item 4 quantity"]').element as HTMLInputElement).value).toBe('3')
  expect((wrapper.get('[aria-label="Item 4 price each"]').element as HTMLInputElement).value).toBe('4.00')
  expect(wrapper.get('.split-sums').text()).toContain('RM 57.00')
  expect(wrapper.find('.split-warning').exists()).toBe(false)
  expect(useReceiptStore().scanToSplit).toBeNull()
})

it('claims what the owner ticked and adds their part to their expenses', async () => {
  const wrapper = mountWithScan()
  await wrapper.get('[aria-label="I had this: Nasi Goreng Kampung"]').setValue(true)
  await wrapper.get('[aria-label="I had this: Teh Ais"]').setValue(true)
  await wrapper.get('[aria-label="How many of item 4 you had"]').setValue('2')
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
  expect(push).toHaveBeenCalledWith({ name: 'owner-bill-split', params: { id: 'bill-1' } })
})

it('makes the split without claiming anything when nothing is ticked', async () => {
  const wrapper = mountWithScan()
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(joinSharedBill).not.toHaveBeenCalled()
  expect(push).toHaveBeenCalledOnce()
})

it('still opens the new split when claiming fails, so it is not made twice', async () => {
  vi.mocked(joinSharedBill).mockRejectedValue(new Error('offline'))
  const wrapper = mountWithScan()
  await wrapper.get('[aria-label="I had this: Teh Ais"]').setValue(true)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(push).toHaveBeenCalledWith({ name: 'owner-bill-split', params: { id: 'bill-1' } })
})

it('offers a new total when an added item changes the sum', async () => {
  const wrapper = mountWithScan()
  await wrapper.findAll('button').find((button) => button.text() === 'Add an item')!.trigger('click')
  await wrapper.get('[aria-label="Item 5 name"]').setValue('Roti Canai')
  await wrapper.get('[aria-label="Item 5 price each"]').setValue('2.50')
  await wrapper.get('.split-warning button').trigger('click')
  expect((wrapper.get('.split-total input').element as HTMLInputElement).value).toBe('65.20')
  expect(wrapper.find('.split-warning').exists()).toBe(false)
})

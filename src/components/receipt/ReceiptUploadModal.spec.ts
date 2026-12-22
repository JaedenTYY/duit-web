import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import ReceiptUploadModal from './ReceiptUploadModal.vue'

const mocks = vi.hoisted(() => ({
  saveReceiptPhoto: vi.fn(),
  noteMissedPhoto: vi.fn(),
  push: vi.fn(),
  receipt: {
    uploading: false, confirming: false, error: null, extraction: { extractionId: 'extraction-1' },
    uploadReceipt: vi.fn(), confirmExtraction: vi.fn(), reset: vi.fn(),
  },
  bill: { uploading: false, error: null, createFromReceipt: vi.fn() },
  transaction: {
    categories: [], fetchCategories: vi.fn(), recordCreatedTransaction: vi.fn(),
    reconcileAfterFinancialMutation: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }), RouterLink: { template: '<a><slot /></a>' } }))
vi.mock('@/lib/driveReceipts', () => ({ saveReceiptPhoto: mocks.saveReceiptPhoto, noteMissedPhoto: mocks.noteMissedPhoto }))
vi.mock('@/api/generated/usage-controller/usage-controller', () => ({ getUsage: vi.fn().mockResolvedValue({ data: [] }) }))
vi.mock('@/stores/receipt', () => ({ useReceiptStore: () => mocks.receipt }))
vi.mock('@/stores/bill', () => ({ useBillStore: () => mocks.bill }))
vi.mock('@/stores/transaction', () => ({ useTransactionStore: () => mocks.transaction }))

const UploadStep = defineComponent({ emits: ['file-selected'], template: '<div class="upload-step" />' })
const ReviewStep = defineComponent({ emits: ['confirm'], template: '<div class="review-step" />' })
const photo = new File(['jpeg'], 'receipt.jpg', { type: 'image/jpeg' })

function mountModal() {
  return mount(ReceiptUploadModal, {
    global: { stubs: { teleport: true, ReceiptUploadStep: UploadStep, ReceiptReviewStep: ReviewStep, AppIcon: true } },
  })
}

describe('ReceiptUploadModal and Google Drive', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:photo')
    URL.revokeObjectURL = vi.fn()
    mocks.receipt.uploadReceipt.mockResolvedValue({})
    mocks.receipt.confirmExtraction.mockResolvedValue({ amount: '84.1000', currency: 'MYR', merchantName: 'Pak Din' })
  })
  afterEach(() => vi.useRealTimers())

  it('keeps the dialog open with Try again when the photo misses Drive, then closes once saved', async () => {
    mocks.saveReceiptPhoto.mockResolvedValueOnce('failed').mockResolvedValueOnce('saved')
    const wrapper = mountModal()
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()
    await wrapper.findAll('.receipt-choice')[0]!.trigger('click')
    await flushPromises()
    wrapper.getComponent(ReviewStep).vm.$emit('confirm', { extractionId: 'extraction-1' })
    await flushPromises()

    expect(mocks.saveReceiptPhoto).toHaveBeenCalledWith('extraction-1', photo)
    expect(wrapper.text()).toContain("The photo wasn't saved to Google Drive.")
    vi.advanceTimersByTime(5000)
    expect(wrapper.emitted('close')).toBeUndefined()

    const retry = wrapper.findAll('button').find(button => button.text() === 'Try again')!
    // Two taps in a row must not put two copies in Drive.
    await Promise.all([retry.trigger('click'), retry.trigger('click')])
    await flushPromises()
    expect(mocks.saveReceiptPhoto).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Photo saved to Duit/Receipts in Google Drive.')
    vi.advanceTimersByTime(1500)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('sends the photo for a bill split from the scan', async () => {
    mocks.bill.createFromReceipt.mockResolvedValue({ id: 'bill-1', sourceReceiptId: 'extraction-2' })
    mocks.saveReceiptPhoto.mockResolvedValue('reconnect')
    const wrapper = mountModal()
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()

    await wrapper.findAll('.receipt-choice')[1]!.trigger('click')
    await flushPromises()

    expect(mocks.saveReceiptPhoto).toHaveBeenCalledWith('extraction-2', photo)
    expect(mocks.push).toHaveBeenCalledWith({ name: 'owner-bill-split', params: { id: 'bill-1' } })
    expect(mocks.noteMissedPhoto.mock.calls[0]![0]).toBe('reconnect')
  })
})

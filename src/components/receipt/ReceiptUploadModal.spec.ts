import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'
import ReceiptUploadModal from './ReceiptUploadModal.vue'

const mocks = vi.hoisted(() => ({
  saveReceiptPhoto: vi.fn(),
  noteMissedPhoto: vi.fn(),
  push: vi.fn(),
  fetchBill: vi.fn(),
  receipt: {
    uploading: false, confirming: false, error: null, extraction: { extractionId: 'extraction-1' },
    uploadReceipt: vi.fn(), cancelUpload: vi.fn(), confirmExtraction: vi.fn(), reset: vi.fn(),
  },
  transaction: {
    categories: [], fetchCategories: vi.fn(), recordCreatedTransaction: vi.fn(),
    reconcileAfterFinancialMutation: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }), RouterLink: { template: '<a><slot /></a>' } }))
vi.mock('@/lib/driveReceipts', () => ({ saveReceiptPhoto: mocks.saveReceiptPhoto, noteMissedPhoto: mocks.noteMissedPhoto }))
vi.mock('@/api/generated/usage-controller/usage-controller', () => ({ getUsage: vi.fn().mockResolvedValue({ data: [] }) }))
const receipt = reactive(mocks.receipt)
const consent = reactive({ asking: null as string | null })
vi.mock('@/stores/receipt', () => ({ useReceiptStore: () => receipt }))
vi.mock('@/stores/consent', () => ({ useConsentStore: () => consent }))
vi.mock('@/stores/transaction', () => ({ useTransactionStore: () => mocks.transaction }))
vi.mock('@/stores/bill', () => ({ useBillStore: () => ({ fetchBill: mocks.fetchBill }) }))

const UploadStep = defineComponent({ emits: ['file-selected'], template: '<div class="upload-step" />' })
const ReviewStep = defineComponent({ emits: ['confirm'], template: '<div class="review-step" />' })
const SplitStep = defineComponent({ emits: ['created', 'back', 'update:saving'], template: '<div class="split-step" />' })
const photo = new File(['jpeg'], 'receipt.jpg', { type: 'image/jpeg' })

function mountModal(props = {}) {
  return mount(ReceiptUploadModal, {
    props,
    global: { stubs: { teleport: true, ReceiptUploadStep: UploadStep, ReceiptReviewStep: ReviewStep, SplitReviewStep: SplitStep, AppIcon: true } },
  })
}

const later = () => {
  let finish!: (value?: unknown) => void
  return { promise: new Promise((resolve) => { finish = resolve }), finish: (value?: unknown) => finish(value) }
}

describe('ReceiptUploadModal and Google Drive', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:photo')
    URL.revokeObjectURL = vi.fn()
    mocks.receipt.uploadReceipt.mockResolvedValue({})
    mocks.fetchBill.mockResolvedValue({})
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

  it('checks a split in the same pop-up as an expense, then opens the split', async () => {
    const wrapper = mountModal()
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()
    await wrapper.findAll('.receipt-choice')[1]!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Check the Details')
    expect(mocks.push).not.toHaveBeenCalled()
    wrapper.getComponent(SplitStep).vm.$emit('created', { id: 'bill-1' })
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({ name: 'owner-bill-split', params: { id: 'bill-1' } })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('covers the whole screen until the split is open, so the form never shows again', async () => {
    const loading = later()
    const opening = later()
    mocks.fetchBill.mockReturnValue(loading.promise)
    mocks.push.mockReturnValue(opening.promise)
    const wrapper = mountModal({ split: true })
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()
    wrapper.getComponent(SplitStep).vm.$emit('update:saving', true)
    await flushPromises()
    expect(wrapper.get('.scan-layer').text()).toBe('Creating your split…')

    wrapper.getComponent(SplitStep).vm.$emit('created', { id: 'bill-1' })
    wrapper.getComponent(SplitStep).vm.$emit('update:saving', false)
    for (const { finish } of [loading, opening]) {
      await flushPromises()
      expect(wrapper.find('.scan-layer').exists()).toBe(true)
      expect(wrapper.emitted('close')).toBeUndefined()
      finish()
    }
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('covers the whole screen until an expense is saved and the totals are up to date', async () => {
    const saving = later()
    const totals = later()
    mocks.receipt.confirmExtraction.mockReturnValue(saving.promise)
    mocks.transaction.reconcileAfterFinancialMutation.mockReturnValueOnce(totals.promise)
    mocks.saveReceiptPhoto.mockResolvedValue('off')
    const wrapper = mountModal()
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()
    await wrapper.findAll('.receipt-choice')[0]!.trigger('click')
    await flushPromises()
    wrapper.getComponent(ReviewStep).vm.$emit('confirm', { extractionId: 'extraction-1' })
    // A second tap while it is saving must not save it twice.
    wrapper.getComponent(ReviewStep).vm.$emit('confirm', { extractionId: 'extraction-1' })
    await flushPromises()
    expect(wrapper.get('.scan-layer').text()).toBe('Saving your expense…')
    saving.finish({ amount: '84.1000', currency: 'MYR', merchantName: 'Pak Din' })
    await flushPromises()
    expect(wrapper.find('.scan-layer').exists()).toBe(true)
    totals.finish()
    await flushPromises()
    expect(wrapper.find('.scan-layer').exists()).toBe(false)
    expect(mocks.receipt.confirmExtraction).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('RM 84.10')
  })

  it('goes straight from the photo to the split when opened to split a bill', async () => {
    const wrapper = mountModal({ split: true, groupId: 'group-1' })
    wrapper.getComponent(UploadStep).vm.$emit('file-selected', photo)
    await flushPromises()

    expect(wrapper.find('.receipt-choice').exists()).toBe(false)
    wrapper.getComponent(SplitStep).vm.$emit('created', { id: 'bill-1' })
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({ name: 'split-group', params: { id: 'group-1' } })
  })

  it('counts the seconds while a photo is read, only after the permission question, and can be cancelled', async () => {
    receipt.uploading = true
    consent.asking = 'receipt_scan'
    const wrapper = mountModal()
    expect(wrapper.text()).not.toContain('elapsed')

    consent.asking = null
    await flushPromises()
    expect(wrapper.text()).toContain('0s elapsed')
    vi.advanceTimersByTime(5000)
    await flushPromises()
    expect(wrapper.text()).toContain('5s elapsed')

    await wrapper.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click')
    expect(receipt.cancelUpload).toHaveBeenCalledOnce()
    receipt.uploading = false
    await flushPromises()
    expect(wrapper.text()).not.toContain('elapsed')
  })
})

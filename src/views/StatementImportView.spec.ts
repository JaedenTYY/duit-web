import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import StatementImportView from './StatementImportView.vue'

// jsdom has no Blob.text(); every browser Duit supports does.
Blob.prototype.text ??= function (this: Blob) {
  return new Promise<string>(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.readAsText(this)
  })
}

const { statementStore, transactionStore, consentStore } = vi.hoisted(() => ({
  consentStore: { asking: null as string | null },
  statementStore: {
    upload: {
      id: 'upload-1', fileName: 'statement.pdf', status: 'pending',
      createdAt: '2026-07-01T00:00:00Z', confirmedAt: null,
      rows: [
        {
          id: 'debit-1', occurredAt: '2026-07-02T04:00:00Z', description: 'Coffee',
          merchantName: 'Cafe', amount: '12.3400', currency: 'MYR', direction: 'debit',
          suggestedCategoryId: null, suggestedCategoryName: null,
          categorisationConfidence: null, status: 'pending', transactionId: null,
        },
        {
          id: 'credit-1', occurredAt: '2026-07-03T04:00:00Z', description: 'Salary credit',
          merchantName: 'Employer', amount: '3200.0000', currency: 'MYR', direction: 'credit',
          suggestedCategoryId: null, suggestedCategoryName: null,
          categorisationConfidence: null, status: 'pending', transactionId: null,
        },
      ],
    } as null | Record<string, unknown>,
    result: null,
    error: null,
    refreshError: null,
    uploading: false,
    confirming: false,
    uploadStatement: vi.fn(),
    cancelUpload: vi.fn(),
    confirmRows: vi.fn(),
    discardUpload: vi.fn(),
  },
  transactionStore: {
    categories: [] as Array<{ id: string; name: string }>,
    fetchCategories: vi.fn(),
    reconcileAfterFinancialMutation: vi.fn(),
  },
}))

vi.mock('@/components/shared/SetupNext.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/api/generated/usage-controller/usage-controller', () => ({ getUsage: vi.fn().mockResolvedValue({ data: [] }) }))
vi.mock('@/stores/consent', () => ({ useConsentStore: () => consentStore }))
vi.mock('@/stores/statement', () => ({ useStatementStore: () => reactive(statementStore) }))
vi.mock('@/stores/transaction', () => ({ useTransactionStore: () => transactionStore }))

describe('StatementImportView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    statementStore.upload = {
      id: 'upload-1', fileName: 'statement.pdf', status: 'pending',
      createdAt: '2026-07-01T00:00:00Z', confirmedAt: null,
      rows: [
        {
          id: 'debit-1', occurredAt: '2026-07-02T04:00:00Z', description: 'Coffee',
          merchantName: 'Cafe', amount: '12.3400', currency: 'MYR', direction: 'debit',
          suggestedCategoryId: null, suggestedCategoryName: null,
          categorisationConfidence: null, status: 'pending', transactionId: null,
        },
        {
          id: 'credit-1', occurredAt: '2026-07-03T04:00:00Z', description: 'Salary credit',
          merchantName: 'Employer', amount: '3200.0000', currency: 'MYR', direction: 'credit',
          suggestedCategoryId: null, suggestedCategoryName: null,
          categorisationConfidence: null, status: 'pending', transactionId: null,
        },
      ],
    }
    statementStore.result = null
    statementStore.error = null
    statementStore.refreshError = null
    statementStore.uploading = false
    statementStore.confirming = false
    consentStore.asking = null
  })

  it('covers the page while a statement is read, once the permission question is answered', () => {
    statementStore.upload = null
    statementStore.uploading = true
    const options = { global: { stubs: { PageHeader: true, ErrorBanner: true, teleport: true } } }
    consentStore.asking = 'statement_import'
    expect(mount(StatementImportView, options).find('.scan-layer').exists()).toBe(false)

    consentStore.asking = null
    const wait = mount(StatementImportView, options).get('.scan-layer')
    expect(wait.text()).toContain('Reading your statement…')
    void wait.get('button').trigger('click')
    expect(statementStore.cancelUpload).toHaveBeenCalledOnce()
  })

  it('swaps the boxes for the chosen category once the rows are imported', async () => {
    transactionStore.categories = [{ id: 'food', name: 'Food & Dining' }]
    const wrapper = mount(StatementImportView, { global: { stubs: { PageHeader: true, ErrorBanner: true } } })
    await wrapper.get('tbody select').setValue('food')
    const rows = statementStore.upload!.rows as Array<Record<string, unknown>>
    reactive(statementStore).upload = { ...statementStore.upload, status: 'confirmed', rows: rows.map((row) => ({ ...row, status: 'imported' })) }
    await nextTick()
    expect(wrapper.get('tbody tr').text()).toContain('Food & Dining')
    expect(wrapper.findAll('select')).toHaveLength(0)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
    expect(wrapper.text()).toContain('2 transactions found')
    expect(wrapper.text()).not.toContain('selected')
  })

  it('does not say an expense from an earlier import has no category', () => {
    const upload = statementStore.upload!
    const rows = upload.rows as Array<Record<string, unknown>>
    Object.assign(upload, { status: 'confirmed', rows: rows.map((row) => ({ ...row, status: 'imported' })) })
    const wrapper = mount(StatementImportView, { global: { stubs: { PageHeader: true, ErrorBanner: true } } })
    expect(wrapper.text()).toContain('Imported')
    expect(wrapper.text()).not.toContain('No category')
  })

  it('keeps credits visible but disables them for import', () => {
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes.some(box => !(box.element as HTMLInputElement).disabled)).toBe(true)
    expect(checkboxes.some(box => (box.element as HTMLInputElement).disabled)).toBe(true)
    expect(wrapper.text()).toContain('Money in. Only spending can be added.')
  })

  it('allows a foreign debit only after its historical rate is entered', async () => {
    const rows = statementStore.upload!.rows as Array<{ currency: string }>
    rows[0].currency = 'THB'
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    const debit = wrapper.get('tbody input[type="checkbox"]')
    expect((debit.element as HTMLInputElement).disabled).toBe(true)
    await wrapper.get('tbody input[inputmode="decimal"]').setValue('0.1245')
    await debit.setValue(true)
    await wrapper.findAll('button').find(button => button.text() === 'Import 1 expense')!.trigger('click')
    expect(statementStore.confirmRows).toHaveBeenCalledWith([{rowId: 'debit-1', categoryId: undefined, fxRate: '0.1245'}])
  })

  it('shows validation errors for wrong statement file type and oversized PDFs', async () => {
    statementStore.upload = null
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    const input = wrapper.get('input[type="file"]')

    await triggerFile(input.element as HTMLInputElement, new File(['text'], 'statement.txt', { type: 'text/plain' }))
    expect(wrapper.get('[role="alert"]').text()).toContain('Choose a PDF statement')
    expect(statementStore.uploadStatement).not.toHaveBeenCalled()

    await triggerFile(
      input.element as HTMLInputElement,
      new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'statement.pdf', { type: 'application/pdf' }),
    )
    expect(wrapper.get('[role="alert"]').text()).toContain('up to 10 MB')
    expect(statementStore.uploadStatement).not.toHaveBeenCalled()
  })

  it('stops a file renamed to .pdf before it is uploaded', async () => {
    statementStore.upload = null
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })

    await triggerFile(
      wrapper.get('input[type="file"]').element as HTMLInputElement,
      new File(['Date,Description,Amount\n'], 'statement.pdf', { type: 'application/pdf' }),
    )

    expect(wrapper.get('[role="alert"]').text()).toContain("This file isn't a PDF")
    expect(statementStore.uploadStatement).not.toHaveBeenCalled()
  })

  it('says so when the browser cannot read the chosen file', async () => {
    statementStore.upload = null
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    const file = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })
    vi.spyOn(file, 'slice').mockReturnValue({ text: () => Promise.reject(new Error('NotReadableError')) } as unknown as Blob)

    await triggerFile(wrapper.get('input[type="file"]').element as HTMLInputElement, file)

    expect(wrapper.get('[role="alert"]').text()).toContain("couldn't read this file")
    expect(statementStore.uploadStatement).not.toHaveBeenCalled()
  })

  it('leaves out a purchase that was refunded in full on the same statement', async () => {
    const rows = statementStore.upload!.rows as Array<Record<string, string>>
    rows.push(
      { ...rows[0], id: 'debit-2', merchantName: 'LAZADA MALAYSIA', amount: '45.9000', occurredAt: '2026-07-04T04:00:00Z' },
      { ...rows[1], id: 'credit-2', merchantName: 'LAZADA', amount: '45.9000', occurredAt: '2026-07-09T04:00:00Z' },
    )
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })

    const lazada = wrapper.get('input[aria-label="Import LAZADA MALAYSIA"]').element as HTMLInputElement
    expect(lazada.checked).toBe(false)
    expect(lazada.disabled).toBe(false)
    // The table (wide screens) and the cards (phones) both say why.
    expect(wrapper.findAll('.statement-note').filter(note => note.text().includes("so it's left out"))).toHaveLength(2)
    await wrapper.findAll('button').find(button => button.text() === 'Import 1 expense')!.trigger('click')
    expect(statementStore.confirmRows).toHaveBeenCalledWith([{ rowId: 'debit-1', categoryId: undefined }])
  })

  it('accepts a PDF with empty browser MIME', async () => {
    statementStore.uploadStatement.mockResolvedValue(statementStore.upload)
    statementStore.upload = null
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })

    await triggerFile(wrapper.get('input[type="file"]').element as HTMLInputElement, fileWithEmptyMime('statement.pdf', 10))
    expect(statementStore.uploadStatement).toHaveBeenCalledWith(expect.objectContaining({ name: 'statement.pdf' }))
  })

  it('reconciles transaction caches after successful statement import', async () => {
    statementStore.confirmRows.mockResolvedValue(undefined)
    const wrapper = mount(StatementImportView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    const importButton = wrapper.findAll('button')
      .find((button) => button.text().includes('Import 1 expense'))

    expect(importButton).toBeTruthy()
    await importButton!.trigger('click')

    expect(statementStore.confirmRows).toHaveBeenCalledWith([{ rowId: 'debit-1', categoryId: undefined }])
    expect(transactionStore.reconcileAfterFinancialMutation).toHaveBeenCalledWith({ refreshTransactions: true })
  })
})

async function triggerFile(input: HTMLInputElement, file: File): Promise<void> {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  })
  input.dispatchEvent(new Event('change'))
  // The PDF signature check reads the file, which finishes a few timer ticks later.
  for (let tick = 0; tick < 5; tick++) await new Promise(resolve => setTimeout(resolve, 0))
  await flushPromises()
}

function fileWithEmptyMime(name: string, size: number): File {
  const bytes = new Uint8Array(size)
  bytes.set(new TextEncoder().encode('%PDF-'))
  const file = new File([bytes], name, { type: '' })
  Object.defineProperty(file, 'type', {
    configurable: true,
    value: '',
  })
  return file
}

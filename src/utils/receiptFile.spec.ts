import { describe, expect, it } from 'vitest'
import type { ReceiptExtractionResponse } from '@/api/generated/model'
import { hardToReadNote } from './receiptFile'

const note = (confidence: ReceiptExtractionResponse['confidence'], fieldsNeedingReview: string[]) =>
  hardToReadNote({ confidence, extractedData: { fieldsNeedingReview } as ReceiptExtractionResponse['extractedData'] })

describe('hardToReadNote', () => {
  it('names the parts to check in a normal sentence', () => {
    expect(note('medium', ['items'])).toBe('Some of this was hard to read. Please check the items.')
    expect(note('medium', ['items', 'tax_amount', 'service_charge'])).toBe('Some of this was hard to read. Please check the items, tax and service charge.')
  })

  it('asks to check everything when the whole photo was unclear, and nothing when it read well', () => {
    expect(note('low', [])).toBe('Some of this was hard to read. Please check everything.')
    expect(note('low', ['ocr_text', 'items'])).toBe('Some of this was hard to read. Please check everything.')
    expect(note('high', [])).toBeNull()
  })
})

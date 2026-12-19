import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectReminder, payReminder, shareMessage } from './shareMessage'

describe('reminders', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('writes plain messages for paying and collecting', () => {
    expect(payReminder('Alex', 'me', 'RM 420.00', 'Penang trip')).toBe(
      'Hi Alex, a quick reminder for Penang trip: you owe me RM 420.00. The split is here:',
    )
    expect(collectReminder('Sarah', 'Alex', 'RM 140.00', 'Penang trip')).toContain('Alex still owes you RM 140.00')
    expect(collectReminder('Sarah', 'I', 'RM 140.00', 'Penang trip')).toContain('I still owe you RM 140.00')
  })

  it('uses the share sheet, falls back to copying, and treats closing the sheet as no error', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share })
    expect(await shareMessage('Hi', 'https://x.test/g')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ text: 'Hi', url: 'https://x.test/g' })

    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await shareMessage('Hi', 'https://x.test/g')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('Hi https://x.test/g')

    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new DOMException('cancel', 'AbortError')) })
    expect(await shareMessage('Hi', 'https://x.test/g')).toBe('cancelled')
  })
})

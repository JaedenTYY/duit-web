import type { Page } from '@playwright/test'

export type Purpose = 'receipt_scan' | 'statement_import' | 'gmail_import' | 'weekly_insight' | 'drive_storage'
const purposes: Purpose[] = ['receipt_scan', 'statement_import', 'gmail_import', 'weekly_insight', 'drive_storage']

export const consents = (granted: Purpose[] = purposes) =>
  purposes.map(purpose => ({ purpose, granted: granted.includes(purpose) }))

const documents = {
  terms: { en: 'Terms and Conditions', ms: 'Terma dan Syarat' },
  privacy: { en: 'Privacy Notice', ms: 'Notis Privasi' },
}

/** Short stand-ins for the two published documents, in the format the API sends. */
export function legalDocument(url: string) {
  const { pathname, searchParams } = new URL(url)
  const type = pathname.endsWith('/terms') ? 'terms' as const : 'privacy' as const
  const language = searchParams.get('language') === 'ms' ? 'ms' as const : 'en' as const
  const sections = Array.from({ length: 21 }, (_, i) => `## ${i + 1}. ${language === 'ms' ? 'Bahagian' : 'Section'} ${i + 1}\n\n${'Plain words. '.repeat(30)}`)
  return {
    type, language, version: '1.0', effectiveAt: '2026-12-24T00:00:00Z', contentHash: '',
    content: `# ${documents[type][language]}\n\n${sections.join('\n\n')}`,
  }
}

export async function agreeToLegalDocuments(page: Page) {
  await page.getByTestId('accept-terms').check()
  await page.getByTestId('acknowledge-privacy').check()
}

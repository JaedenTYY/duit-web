import type { ConsentResponsePurpose } from '@/api/generated/model'

export type ConsentPurpose = ConsentResponsePurpose

interface PurposeText {
  name: string
  /** The question asked right before the first use. */
  ask: string
  why: string
  sent: string
  receiver: string
  without: string
  /** Shown where the feature was started, after "Not now". */
  declined: string
  /** What turning it off later does. */
  withdrawing: string
  /** The part of the Privacy Notice that covers it. */
  noticeSection: number
}

/** Must say the same as the Privacy Notice (sections 4 to 7 and 11). */
export const consentPurposes: Record<ConsentPurpose, PurposeText> = {
  receipt_scan: {
    name: 'Receipt Scanning',
    ask: 'Let AI read your receipts?',
    why: 'To fill in the shop, date, items and amounts for you.',
    sent: 'The whole photo, then the text read from it. Cover anything in the photo you don\'t want to share.',
    receiver: 'Google Cloud Vision reads the photo. Google Gemini picks out the details from the text.',
    without: 'You can still type expenses in yourself.',
    declined: "Receipt scanning is off, so the photo wasn't sent. You can type the expense in instead.",
    withdrawing: 'Turning this off stops new scans. Expenses you saved stay.',
    noticeSection: 4,
  },
  statement_import: {
    name: 'Bank Statement Import',
    ask: 'Let AI read your bank statements?',
    why: 'To list the payments so you can choose which ones to add.',
    sent: 'The text from the PDF, with names, descriptions and amounts. The PDF itself is not sent.',
    receiver: 'Google Gemini.',
    without: 'You can still type expenses in yourself.',
    declined: "Bank statement import is off, so the file wasn't sent. You can type expenses in instead.",
    withdrawing: 'Turning this off stops new imports. Expenses you saved stay.',
    noticeSection: 5,
  },
  gmail_import: {
    name: 'Gmail Receipts',
    ask: 'Let Duit find receipts in Gmail?',
    why: 'To suggest expenses from the receipts in your email.',
    sent: 'The sender, subject, date and text of emails from the last 30 days that look like receipts.',
    receiver: 'Duit reads them from Gmail. Google Gemini picks out the purchase.',
    without: 'Duit won\'t open your email. Everything else works as usual.',
    declined: "Gmail receipts are off, so Duit didn't open your email.",
    withdrawing: 'Turning this off also disconnects Gmail. Expenses you saved stay.',
    noticeSection: 6,
  },
  weekly_insight: {
    name: 'AI Weekly Reviews',
    ask: 'Let AI write your weekly review?',
    why: 'To sum up your week in a few sentences.',
    sent: 'Your weekly totals, categories, top shops, largest payments and shared bill totals. Your name and email are not added.',
    receiver: 'Google Gemini.',
    without: 'You still see your totals, categories and alerts.',
    declined: 'AI reviews are off, so nothing was sent. Your totals and charts still work.',
    withdrawing: 'Turning this off stops new reviews, including automatic ones. Old reviews stay.',
    noticeSection: 7,
  },
  drive_storage: {
    name: 'Google Drive Storage',
    ask: 'Let Duit save to your Google Drive?',
    why: 'To keep your receipt photos, or a Sheet of your expenses, in your own Drive.',
    sent: 'Photos of receipts you scan, and your expenses when you make a Sheet.',
    receiver: 'Your own Google Drive. Duit can only see the files it makes there.',
    without: 'Receipt photos aren\'t kept anywhere, and you can still download your data as a ZIP.',
    declined: 'Google Drive storage is off, so nothing was sent to Drive.',
    withdrawing: 'Turning this off also disconnects Drive. Files already in your Drive stay there.',
    noticeSection: 11,
  },
}

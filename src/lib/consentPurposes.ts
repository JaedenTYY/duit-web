import type { ConsentResponsePurpose } from '@/api/generated/model'

export type ConsentPurpose = ConsentResponsePurpose

interface PurposeText {
  name: string
  /** The question asked right before the first use. */
  ask: string
  /** What is sent, to whom, what for, and what happens after a no. */
  explain: string
  /** One line on the permissions page. */
  why: string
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
    ask: 'Let Google read your receipts?',
    explain: "Duit sends the photo to Google's AI to pick out the shop, items and total. Cover anything private first. If you say no, you can still type expenses in.",
    why: 'To fill in the shop, date, items and amounts for you.',
    declined: "Receipt scanning is off, so the photo wasn't sent. You can type the expense in instead.",
    withdrawing: 'Turning this off stops new scans. Expenses you saved stay.',
    noticeSection: 4,
  },
  statement_import: {
    name: 'Bank Statement Import',
    ask: 'Let Google read your bank statement?',
    explain: "Duit sends the text of the statement, with its names and amounts, to Google's AI to list your payments. The PDF itself isn't sent. If you say no, you can still type expenses in.",
    why: 'To list the payments so you can choose which ones to add.',
    declined: "Bank statement import is off, so the file wasn't sent. You can type expenses in instead.",
    withdrawing: 'Turning this off stops new imports. Expenses you saved stay.',
    noticeSection: 5,
  },
  gmail_import: {
    name: 'Gmail Receipts',
    ask: 'Let Duit look for receipts in Gmail?',
    explain: "Duit opens emails from the last 30 days that look like receipts, and sends their text to Google's AI to find what you bought. If you say no, Duit won't open your email.",
    why: 'To suggest expenses from the receipts in your email.',
    declined: "Gmail receipts are off, so Duit didn't open your email.",
    withdrawing: 'Turning this off also disconnects Gmail. Expenses you saved stay.',
    noticeSection: 6,
  },
  weekly_insight: {
    name: 'AI Weekly Reviews',
    ask: 'Let Google write your weekly review?',
    explain: "Duit sends your weekly totals, categories, top shops, largest payments and shared bill totals to Google's AI. Your name and email aren't added. If you say no, you still see your totals and charts.",
    why: 'To sum up your week in a few sentences.',
    declined: 'AI reviews are off, so nothing was sent. Your totals and charts still work.',
    withdrawing: 'Turning this off stops new reviews, including automatic ones. Old reviews stay.',
    noticeSection: 7,
  },
  drive_storage: {
    name: 'Google Drive Storage',
    ask: 'Let Duit save to your Google Drive?',
    explain: "Duit puts photos of receipts you scan, and a Sheet of your expenses if you make one, in your own Drive. It can only see the files it makes there. If you say no, nothing is saved to Drive.",
    why: 'To keep your receipt photos, or a Sheet of your expenses, in your own Drive.',
    declined: 'Google Drive storage is off, so nothing was sent to Drive.',
    withdrawing: 'Turning this off also disconnects Drive. Files already in your Drive stay there.',
    noticeSection: 11,
  },
}

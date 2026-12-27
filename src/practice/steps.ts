export interface PracticeStep {
  /** data-tour on the part of the page this step points at. */
  target: string
  path: string
  title: string
  body: string
  /** Which of the four parts it belongs to, for the dots. */
  part: 1 | 2 | 3
  /** The person taps the real thing to go on. Without it, the card has a Next button. */
  tap?: boolean
}

const HOME = '/dashboard'

export const PRACTICE_STEPS: PracticeStep[] = [
  { part: 1, path: HOME, target: 'spend', title: 'A Sample Month', body: 'These expenses are made up, so try anything.' },
  { part: 1, path: HOME, target: 'add', tap: true, title: 'Add an Expense', body: 'Tap the plus.' },
  { part: 1, path: HOME, target: 'scan', tap: true, title: 'Scan a Receipt', body: 'Duit reads the photo for you.' },
  { part: 1, path: HOME, target: 'sample-receipt', tap: true, title: 'Use This Receipt', body: 'Later, take a photo of your own.' },
  { part: 1, path: HOME, target: 'add-expense', tap: true, title: 'Yours or Shared?', body: 'This one is all yours.' },
  { part: 1, path: HOME, target: 'category', tap: true, title: 'Pick the Category', body: 'Duit suggests one from the shop name.' },
  { part: 1, path: HOME, target: 'save-receipt', tap: true, title: 'Check and Save', body: 'You can fix anything before saving.' },
  { part: 1, path: HOME, target: 'spend', title: 'It Counts Right Away', body: 'RM 23.40 is now in your total.' },
  { part: 2, path: HOME, target: 'alert', tap: true, title: 'Something Unusual', body: 'Alerts start after your first 100 expenses.' },
  { part: 2, path: '/review', target: 'alert-row', tap: true, title: 'See Why', body: 'Tap the expense.' },
  { part: 2, path: '/review', target: 'alert-expected', tap: true, title: 'Was It You?', body: 'If so, tell Duit it was expected.' },
  { part: 3, path: '/review', target: 'split', tap: true, title: 'Split with Friends', body: 'Tap Friends.' },
  { part: 3, path: '/friends', target: 'group', tap: true, title: 'One Trip, One Group', body: 'Every receipt goes in here.' },
  { part: 3, path: '/split-groups/sample', target: 'settle', tap: true, title: 'Settle Up Once', body: 'Friends pay each other directly. Duit only does the maths.' },
  { part: 3, path: '/split-groups/sample', target: 'share', title: 'Friends Join by Link', body: 'They pick what they had, with no account.' },
]

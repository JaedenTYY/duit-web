import type { AppIconName } from '@/components/shared/AppIcon.vue'
import type {
  FinancialHabitsResponse,
  SaveFinancialHabitsRequest,
} from '@/api/generated/model'

export type HabitKey = keyof SaveFinancialHabitsRequest

export interface HabitOption<V extends string = string> {
  value: V
  label: string
  hint: string
  icon: AppIconName
}

export interface HabitQuestion {
  key: HabitKey
  title: string
  /** Names the question on the summary chip when it was skipped. */
  topic: string
  subtitle: string
  options: HabitOption[]
}

// Order here is the order the onboarding asks them in.
export const HABIT_QUESTIONS: HabitQuestion[] = [
  {
    key: 'paymentMethod',
    title: 'How do you usually pay?',
    topic: 'Paying',
    subtitle: 'So Duit knows where your spending will come from.',
    options: [
      { value: 'CASH', label: 'Mostly cash', hint: 'Kopitiam, pasar, hawker stalls', icon: 'receipt' },
      { value: 'CARD', label: 'Debit or credit card', hint: 'Tap, online banking, card statements', icon: 'card' },
      { value: 'EWALLET', label: 'E-wallets', hint: 'Touch ’n Go, GrabPay, ShopeePay', icon: 'wallet' },
      { value: 'MIXED', label: 'A bit of everything', hint: 'Whatever is closest to hand', icon: 'list' },
    ],
  },
  {
    key: 'incomeCycle',
    title: 'How does money come in?',
    topic: 'Income',
    subtitle: 'Helps us frame your month around your real cash flow.',
    options: [
      { value: 'MONTHLY', label: 'Monthly salary', hint: 'Gaji once a month', icon: 'card' },
      { value: 'BIWEEKLY', label: 'Every two weeks', hint: 'Shift or part-time pay', icon: 'list' },
      { value: 'IRREGULAR', label: 'It varies', hint: 'Freelance, gig, or commission', icon: 'insights' },
      { value: 'ALLOWANCE', label: 'Allowance or PTPTN', hint: 'Student or family support', icon: 'user' },
    ],
  },
  {
    key: 'topSpendArea',
    title: 'Where does most of it go?',
    topic: 'Spending',
    subtitle: 'We’ll keep a closer eye on this in your weekly review.',
    options: [
      { value: 'FOOD', label: 'Food & drinks', hint: 'Makan, coffee, delivery', icon: 'receipt' },
      { value: 'TRANSPORT', label: 'Getting around', hint: 'Grab, petrol, tolls, LRT', icon: 'link' },
      { value: 'SHOPPING', label: 'Shopping', hint: 'Shopee, Lazada, malls', icon: 'card' },
      { value: 'BILLS', label: 'Bills & rent', hint: 'Rent, utilities, phone', icon: 'home' },
      { value: 'FUN', label: 'Fun & hobbies', hint: 'Movies, games, trips', icon: 'insights' },
    ],
  },
  {
    key: 'splitFrequency',
    title: 'How often do you split bills?',
    topic: 'Splitting',
    subtitle: 'Group dinners, shared rides, house expenses.',
    options: [
      { value: 'RARELY', label: 'Rarely', hint: 'Mostly just me', icon: 'user' },
      { value: 'MONTHLY', label: 'A few times a month', hint: 'Occasional group plans', icon: 'users' },
      { value: 'WEEKLY', label: 'Every week', hint: 'Housemates, colleagues, regular gang', icon: 'users' },
    ],
  },
  {
    key: 'primaryGoal',
    title: 'What do you want Duit to help with most?',
    topic: 'Goal',
    subtitle: 'We’ll put this front and centre on your home screen.',
    options: [
      { value: 'TRACK', label: 'See where my money goes', hint: 'No more month-end surprises', icon: 'list' },
      { value: 'SAVE', label: 'Spend less, save more', hint: 'Spot easy wins each week', icon: 'insights' },
      { value: 'CATCH_UNUSUAL', label: 'Catch unusual charges', hint: 'Know when something looks off', icon: 'check' },
      { value: 'SPLIT_FAIRLY', label: 'Split costs fairly', hint: 'Stop chasing friends for money', icon: 'users' },
    ],
  },
]

export interface HabitAction {
  title: string
  detail: string
  to: string
  icon: AppIconName
}

const CAPTURE_ACTION: Record<NonNullable<FinancialHabitsResponse['paymentMethod']>, HabitAction> = {
  CASH: { title: 'Scan your next receipt', detail: 'Cash leaves no trail, so a quick photo keeps it on record.', to: '/inbox', icon: 'camera' },
  CARD: { title: 'Import a bank statement', detail: 'Upload a PDF statement to bring in a month of card spending at once.', to: '/statements', icon: 'card' },
  EWALLET: { title: 'Connect Gmail Receipts', detail: 'Pull e-wallet and online-order receipts in automatically.', to: '/gmail', icon: 'mail' },
  MIXED: { title: 'Set up your imports', detail: 'Receipts, statements and Gmail all land in one place.', to: '/inbox', icon: 'receipt' },
}

const GOAL_ACTION: Record<NonNullable<FinancialHabitsResponse['primaryGoal']>, HabitAction> = {
  TRACK: { title: 'Add your first expense', detail: 'Every entry makes your monthly picture sharper.', to: '/transactions?add=1', icon: 'plus' },
  SAVE: { title: 'Open your weekly review', detail: 'See what changed this week and where you could cut back.', to: '/insights', icon: 'insights' },
  CATCH_UNUSUAL: { title: 'Check unusual spending', detail: 'Duit flags charges that don’t fit your usual pattern.', to: '/insights#anomalies', icon: 'check' },
  SPLIT_FAIRLY: { title: 'Split your next bill', detail: 'Share a receipt link and let friends claim their items.', to: '/split-bill', icon: 'users' },
}

const SPLIT_ACTION: HabitAction = {
  title: 'Split a shared bill',
  detail: 'You split often, so start a split straight from a receipt.',
  to: '/split-bill',
  icon: 'users',
}

/** Up to three first steps, most relevant first, never repeating a destination. */
export function recommendedActions(
  habits: Pick<FinancialHabitsResponse, 'paymentMethod' | 'primaryGoal' | 'splitFrequency'>
): HabitAction[] {
  const candidates = [
    habits.paymentMethod ? CAPTURE_ACTION[habits.paymentMethod] : undefined,
    habits.primaryGoal ? GOAL_ACTION[habits.primaryGoal] : undefined,
    ...(habits.splitFrequency && habits.splitFrequency !== 'RARELY' ? [SPLIT_ACTION] : []),
  ]
  const seen = new Set<string>()
  return candidates.filter((action): action is HabitAction => !!action && !seen.has(action.to) && !!seen.add(action.to)).slice(0, 3)
}

export function optionLabel(key: HabitKey, value: string): string {
  return HABIT_QUESTIONS.find((q) => q.key === key)?.options.find((o) => o.value === value)?.label ?? value
}

/** Tour copy that refers back to what the user told us. */
export function tourCopy(habits: FinancialHabitsResponse | null) {
  const area = habits?.topSpendArea ? optionLabel('topSpendArea', habits.topSpendArea).toLowerCase() : 'your top category'
  const capture = habits?.paymentMethod ? CAPTURE_ACTION[habits.paymentMethod] : null
  return {
    spend: habits?.incomeCycle === 'IRREGULAR'
      ? 'Your running total for the month. With income that varies, this is the number to glance at before big spends.'
      : 'Your running total for the month, broken down by category as you record spending.',
    quick: capture ? `Add an expense or start a group for a trip. Based on how you pay, a good first step is: ${capture.title}.`
      : 'Add an expense in seconds, or start a group for a trip or day out. The + button below scans a receipt.',
    review: habits?.primaryGoal === 'CATCH_UNUSUAL'
      ? 'This is where unusual charges show up first. You said this matters most, so it’s at the top.'
      : 'Unusual charges and bills waiting on friends show up here, so nothing slips past you.',
    week: `Every week Duit summarises what changed, with a closer look at ${area}.`,
    expenses: 'Every expense in one list. Filter by category, amount or source, and open Insights for the AI review.',
    split: habits?.splitFrequency === 'WEEKLY'
      ? 'You split every week, so this will be a regular stop: groups, quick splits and invite links. Friends need no account.'
      : 'Groups, quick splits and invite links live here. Friends claim their items without creating an account.',
    you: 'Add your payment QR so friends can pay you back, pick your currency, and replay this walkthrough anytime.',
  }
}

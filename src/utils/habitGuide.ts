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
  subtitle: string
  options: HabitOption[]
}

// Only questions that change what Duit shows. The API also stores income, top spending and goal,
// but nothing uses them yet, so new users are not asked.
export const HABIT_QUESTIONS: HabitQuestion[] = [
  {
    key: 'paymentMethod',
    title: 'How do you usually pay?',
    subtitle: 'So Duit can suggest the easiest way to start.',
    options: [
      { value: 'CASH', label: 'Mostly cash', hint: 'Kopitiam, pasar, hawker stalls', icon: 'receipt' },
      { value: 'CARD', label: 'Debit or credit card', hint: 'Tap, online banking, card statements', icon: 'card' },
      { value: 'EWALLET', label: 'E-wallets', hint: 'Touch ’n Go, GrabPay, ShopeePay', icon: 'wallet' },
      { value: 'MIXED', label: 'A bit of everything', hint: 'Whatever is closest to hand', icon: 'list' },
    ],
  },
  {
    key: 'splitFrequency',
    title: 'How often do you split bills?',
    subtitle: 'Group dinners, shared rides, house expenses.',
    options: [
      { value: 'RARELY', label: 'Rarely', hint: 'Mostly just me', icon: 'user' },
      { value: 'MONTHLY', label: 'A few times a month', hint: 'Occasional group plans', icon: 'users' },
      { value: 'WEEKLY', label: 'Every week', hint: 'Housemates, colleagues, regular gang', icon: 'users' },
    ],
  },
]

export type SetupKey = 'gmail' | 'statement' | 'scan' | 'drive'

export interface SetupStep {
  key: SetupKey
  title: string
  detail: string
  to: string
  icon: AppIconName
}

const SETUP: Record<SetupKey, SetupStep> = {
  gmail: { key: 'gmail', title: 'Connect Gmail', detail: 'Find the receipts in your email', to: '/gmail', icon: 'mail' },
  statement: { key: 'statement', title: 'Import a bank statement', detail: 'A month of spending from one PDF', to: '/statements', icon: 'card' },
  scan: { key: 'scan', title: 'Scan a receipt', detail: 'Take a photo and Duit reads it', to: '/inbox?scan=1', icon: 'camera' },
  drive: { key: 'drive', title: 'Save to Google Drive', detail: 'Keep your receipt photos', to: '/settings/privacy', icon: 'cloud' },
}

const FIRST_STEP: Record<NonNullable<FinancialHabitsResponse['paymentMethod']>, SetupKey> = {
  CASH: 'scan',
  CARD: 'statement',
  EWALLET: 'gmail',
  MIXED: 'gmail',
}

/** Every way to fill Duit, starting with the one that suits how the user pays. Drive is last: it needs receipts. */
export function setupSteps(habits: Pick<FinancialHabitsResponse, 'paymentMethod'> | null): SetupStep[] {
  const first = habits?.paymentMethod ? FIRST_STEP[habits.paymentMethod] : 'gmail'
  const rest = (['gmail', 'statement', 'scan', 'drive'] as const).filter((key) => key !== first)
  return [first, ...rest].map((key) => SETUP[key])
}

/** The next unfinished step after the current one, wrapping round to any that were skipped. */
export function nextSetupStep<S extends { key: SetupKey; done: boolean }>(steps: S[], current: SetupKey): S | undefined {
  const at = steps.findIndex((step) => step.key === current)
  return [...steps.slice(at + 1), ...steps.slice(0, Math.max(at, 0))].find((step) => !step.done)
}

export interface TourStep {
  /** Matches data-tour="<key>" on the part of the page to point at. */
  key: string
  title: string
  body: string
}

const SETUP_TOUR: Partial<Record<SetupKey, Omit<TourStep, 'key'>>> = {
  gmail: {
    title: 'Receipts from Your Gmail',
    body: 'Duit finds receipts in your last 30 days of email. You choose which ones to add.',
  },
  statement: {
    title: 'A Month from One PDF',
    body: 'Upload a bank statement and Duit lists your spending for you to check.',
  },
  drive: {
    title: 'A Copy in Your Google Drive',
    body: 'Save each receipt photo to your own Drive, or export your expenses to a Google Sheet.',
  },
}

/** The walkthrough: each import on Home, then adding by hand, friends, and the best first step. */
export function tourSteps(steps: (SetupStep & { done: boolean })[], habits: FinancialHabitsResponse | null): TourStep[] {
  const first = steps.find((step) => !step.done)
  return [
    ...steps.flatMap(({ key }) => (SETUP_TOUR[key] ? [{ key: `setup-${key}`, ...SETUP_TOUR[key] }] : [])),
    { key: 'add', title: 'Add Anything Here', body: 'Tap + to scan a receipt, type in an expense or split a bill.' },
    {
      key: 'split',
      title: 'Split with Friends',
      body: `${habits?.splitFrequency === 'WEEKLY' ? 'You split every week, so you’ll be here often. ' : ''}Share a link and friends pick what they had. They don’t need an account.`,
    },
    first
      ? { key: 'setup', title: 'Ready to Start?', body: `${first.title} first. The rest will wait for you here on Home.` }
      : { key: 'setup', title: 'You’re All Set', body: 'Everything is connected. You can replay this from Profile.' },
  ]
}

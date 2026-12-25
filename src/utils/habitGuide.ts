import type { AppIconName } from '@/components/shared/AppIcon.vue'
import type {
  FinancialHabitsResponse,
  SaveFinancialHabitsRequest,
} from '@/api/generated/model'

export type HabitKey = keyof SaveFinancialHabitsRequest

export interface HabitOption<V extends string = string> {
  value: V
  label: string
  icon: AppIconName
}

export interface HabitQuestion {
  key: HabitKey
  title: string
  options: HabitOption[]
}

// Only questions that change what Duit shows. The API also stores income, top spending and goal,
// but nothing uses them yet, so new users are not asked.
export const HABIT_QUESTIONS: HabitQuestion[] = [
  {
    key: 'paymentMethod',
    title: 'How do you usually pay?',
    options: [
      { value: 'CASH', label: 'Mostly cash', icon: 'receipt' },
      { value: 'CARD', label: 'Debit or credit card', icon: 'card' },
      { value: 'EWALLET', label: 'E-wallets', icon: 'wallet' },
      { value: 'MIXED', label: 'A bit of everything', icon: 'list' },
    ],
  },
  {
    key: 'splitFrequency',
    title: 'How often do you split bills?',
    options: [
      { value: 'RARELY', label: 'Rarely', icon: 'user' },
      { value: 'MONTHLY', label: 'A few times a month', icon: 'users' },
      { value: 'WEEKLY', label: 'Every week', icon: 'users' },
    ],
  },
]

export type SetupKey = 'gmail' | 'statement' | 'scan' | 'drive'

export interface SetupStep {
  key: SetupKey
  title: string
  to: string
  icon: AppIconName
}

const SETUP: Record<SetupKey, SetupStep> = {
  gmail: { key: 'gmail', title: 'Connect Gmail', to: '/gmail', icon: 'mail' },
  statement: { key: 'statement', title: 'Import a bank statement', to: '/statements', icon: 'card' },
  scan: { key: 'scan', title: 'Scan a receipt', to: '/inbox?scan=1', icon: 'camera' },
  drive: { key: 'drive', title: 'Save to Google Drive', to: '/settings/privacy', icon: 'cloud' },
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
    body: 'Duit finds them. You choose which to add.',
  },
  statement: {
    title: 'A Month from One PDF',
    body: 'Upload a statement and pick what to add.',
  },
  drive: {
    title: 'A Copy in Your Google Drive',
    body: 'Keep receipt photos, or a Sheet of your expenses.',
  },
}

/** The walkthrough: each import on Home, then adding by hand, friends, and the best first step. */
export function tourSteps(steps: (SetupStep & { done: boolean })[]): TourStep[] {
  const first = steps.find((step) => !step.done)
  return [
    ...steps.flatMap(({ key }) => (SETUP_TOUR[key] ? [{ key: `setup-${key}`, ...SETUP_TOUR[key] }] : [])),
    { key: 'add', title: 'Add Anything Here', body: 'Scan a receipt, type in an expense or split a bill.' },
    {
      key: 'split',
      title: 'Split with Friends',
      body: 'Share a link and friends pick what they had. No account needed.',
    },
    first
      ? { key: 'setup', title: 'Ready to Start?', body: `${first.title} first. The rest stays here on Home.` }
      : { key: 'setup', title: 'You’re All Set', body: 'You can replay this from Profile.' },
  ]
}

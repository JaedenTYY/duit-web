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

// The only question that changes what Duit shows. The API also stores income, top spending, split frequency
// and goal, but nothing uses them yet, so new users are not asked.
export const PAYMENT_QUESTION: HabitQuestion = {
  key: 'paymentMethod',
  title: 'How do you usually pay?',
  options: [
    { value: 'CASH', label: 'Mostly cash', icon: 'receipt' },
    { value: 'CARD', label: 'Debit or credit card', icon: 'card' },
    { value: 'EWALLET', label: 'E-wallets', icon: 'wallet' },
    { value: 'MIXED', label: 'A bit of everything', icon: 'list' },
  ],
}

export type SetupKey = 'scan' | 'type' | 'statement' | 'gmail' | 'drive'

export interface SetupStep {
  key: SetupKey
  title: string
  to: string
  icon: AppIconName
}

const SETUP: Record<SetupKey, SetupStep> = {
  type: { key: 'type', title: 'Type in an expense', to: '/transactions?add=1', icon: 'plus' },
  gmail: { key: 'gmail', title: 'Connect Gmail', to: '/gmail', icon: 'mail' },
  statement: { key: 'statement', title: 'Import a bank statement', to: '/statements', icon: 'card' },
  scan: { key: 'scan', title: 'Scan a receipt', to: '/inbox?scan=1', icon: 'camera' },
  drive: { key: 'drive', title: 'Save to Google Drive', to: '/settings/privacy', icon: 'cloud' },
}

// Scanning works for everyone, so it leads. Gmail comes late: Google lets in only the addresses added to Duit's test list.
const ORDER: SetupKey[] = ['scan', 'type', 'statement', 'gmail', 'drive']

/** Every way to fill Duit. Paying by card puts the statement first. Drive is last: it needs receipts. */
export function setupSteps(habits: Pick<FinancialHabitsResponse, 'paymentMethod'> | null): SetupStep[] {
  const order = habits?.paymentMethod === 'CARD'
    ? ['statement' as const, ...ORDER.filter((key) => key !== 'statement')]
    : ORDER
  return order.map((key) => SETUP[key])
}

/** The next unfinished step after the current one, wrapping round to any that were skipped. */
export function nextSetupStep<S extends { key: SetupKey; done: boolean }>(steps: S[], current: SetupKey): S | undefined {
  const at = steps.findIndex((step) => step.key === current)
  return [...steps.slice(at + 1), ...steps.slice(0, Math.max(at, 0))].find((step) => !step.done)
}

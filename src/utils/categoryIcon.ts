import type { AppIconName } from '@/components/shared/AppIcon.vue'

// Categories are stored with emoji; the app draws its own line icons instead.
const ICONS: Record<string, AppIconName> = {
  'Food & Dining': 'food',
  Transport: 'car',
  Shopping: 'bag',
  Entertainment: 'film',
  'Health & Medical': 'heart',
  Utilities: 'bolt',
  Salary: 'wallet',
  Investment: 'trend',
  Transfer: 'transfer',
}

export function categoryIcon(name: string | null | undefined): AppIconName {
  return (name && ICONS[name]) || 'tag'
}

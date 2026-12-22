import type { UsageResponse, UsageResponseFeature } from '@/api/generated/model'

const NOUNS: Record<UsageResponseFeature, [one: string, many: string]> = {
  receipt: ['scan', 'scans'],
  statement: ['import', 'imports'],
  insight: ['review', 'reviews'],
}

/** "8:00 am", on the user's own clock. */
export function clockTime(instant: string): string {
  return new Date(instant).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })
}

/** What is left, and when more arrive if the user has to wait. */
export function usageText(usage: UsageResponse, now = new Date()): string {
  const [one, many] = NOUNS[usage.feature]
  if (usage.dayLeft <= 0) return `No ${many} left. More at ${clockTime(usage.dayResetsAt)}.`
  const left = `${usage.dayLeft} of ${usage.dayLimit} ${many} left today`
  return usage.nextAt && new Date(usage.nextAt) > now
    ? `Next ${one} at ${clockTime(usage.nextAt)} · ${left}`
    : left
}

import type { InsightWeekExpense, InsightWeekResponse } from '@/api/generated/model'
import { addDecimalStrings, toPresentationNumber } from './financialDecimal'
import { instantToLocalDateTimeInput } from './localDateTime'

// The same colours as the monthly breakdown: the four biggest, then one for the rest.
const COLOURS = ['#C9772E', '#A0566E', '#4C8466', '#3F6C98']
const REST = '#B5AFA4'

export interface WeekCategory {
  name: string
  total: string
  colour: string
  /** Null when there was nothing in this category the week before. */
  change: number | null
}

export interface WeekDay {
  date: string
  total: string
  parts: { name: string; colour: string; total: string }[]
}

export function expenseDay(expense: InsightWeekExpense): string {
  return instantToLocalDateTimeInput(expense.occurredAt).slice(0, 10)
}

export function sumExpenses(expenses: InsightWeekExpense[]): string {
  return addDecimalStrings(expenses.map((expense) => expense.amount))
}

export function percentChange(now: string, before: string): number | null {
  const from = toPresentationNumber(before)
  return from > 0 ? Math.round(((toPresentationNumber(now) - from) / from) * 100) : null
}

export function weekCategories(week: InsightWeekResponse): WeekCategory[] {
  const names = [...new Set(week.expenses.map((expense) => expense.categoryName))]
  return names
    .map((name) => ({ name, total: sumExpenses(week.expenses.filter((expense) => expense.categoryName === name)) }))
    .sort((a, b) => Number(b.total) - Number(a.total) || a.name.localeCompare(b.name))
    .map((category, index) => ({
      ...category,
      colour: COLOURS[index] ?? REST,
      change: percentChange(
        category.total,
        week.previousCategories.find((before) => before.categoryName === category.name)?.amount ?? '0'
      ),
    }))
}

export function weekDays(week: InsightWeekResponse, categories: WeekCategory[]): WeekDay[] {
  const start = Date.parse(`${week.periodStart}T00:00:00Z`)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start + index * 86_400_000).toISOString().slice(0, 10)
    const expenses = week.expenses.filter((expense) => expenseDay(expense) === date)
    return {
      date,
      total: sumExpenses(expenses),
      parts: categories
        .map(({ name, colour }) => ({
          name, colour, total: sumExpenses(expenses.filter((expense) => expense.categoryName === name)),
        }))
        .filter((part) => Number(part.total) > 0),
    }
  })
}

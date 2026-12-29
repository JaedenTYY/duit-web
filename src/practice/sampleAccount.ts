import type { AxiosRequestConfig } from 'axios'
import type {
  AnomalyAlertResponse,
  CategorisationResult,
  CategoryResponse,
  ConfirmExtractionRequest,
  ConsentResponse,
  FinancialHabitsResponse,
  LegalStatusResponse,
  MonthlySummaryResponse,
  ReceiptExtractionResponse,
  SplitGroupResponse,
  SplitGroupSummaryResponse,
  TransactionPageResponse,
  TransactionResponse,
} from '@/api/generated/model'
import { ConsentResponsePurpose } from '@/api/generated/model'
import { useAuthStore } from '@/stores/auth'
import { addDecimalStrings } from '@/utils/financialDecimal'
import { currentReportingYearMonth } from '@/utils/localDateTime'

// Answers the app's own requests during the walkthrough, so people practise on the real screens
// while nothing they do reaches the server.

const CATEGORIES: CategoryResponse[] = ['Food & Dining', 'Transport', 'Shopping', 'Utilities']
  .map((name) => ({ id: name, name }))
const PLACE = 'Restoran Seri Pagi'

/** Some days ago, but never before this month, so every row belongs to the month's total. */
function daysAgo(days: number): string {
  const { year, month } = currentReportingYearMonth()
  const first = new Date(`${year}-${String(month).padStart(2, '0')}-01T09:00:00+08:00`).getTime()
  return new Date(Math.max(first, Date.now() - days * 86_400_000)).toISOString()
}

function expense(id: string, merchantName: string, categoryName: string, amount: string, occurredAt: string): TransactionResponse {
  return {
    id, merchantName, categoryName, categoryId: categoryName, amount, amountMyr: amount, personalAmount: amount, occurredAt,
    createdAt: occurredAt, currency: 'MYR', fxRate: '1.000000', source: 'manual', userId: 'sample', version: 0,
  }
}

const startingExpenses = () => [
  expense('gadget', 'Kedai Gajet', 'Shopping', '899.0000', daysAgo(1)),
  expense('market', 'Pasar Segar', 'Food & Dining', '86.9000', daysAgo(2)),
  expense('petrol', 'Stesen Minyak', 'Transport', '50.0000', daysAgo(3)),
  expense('lunch', 'Nasi Campur Kak Ros', 'Food & Dining', '12.5000', daysAgo(4)),
  expense('phone', 'Phone bill', 'Utilities', '38.0000', daysAgo(6)),
]

const alert = (): AnomalyAlertResponse => ({
  id: 'gadget-alert', transactionId: 'gadget', merchantName: 'Kedai Gajet', categoryName: 'Shopping',
  amount: '899.0000', currency: 'MYR', createdAt: daysAgo(1), status: 'pending',
  title: '', reason: '', explanation: '', anomalyScore: 0.9, threshold: 0.7,
  plainReasons: ['Much more than you usually spend on Shopping.'],
  evidence: { basedOn: 24, usualLow: '25.0000', usualHigh: '140.0000' },
  features: {} as AnomalyAlertResponse['features'], // No screen reads these.
})

let expenses = startingExpenses()
let alerts = [alert()]

export function resetSample(): void {
  expenses = startingExpenses()
  alerts = [alert()]
}

function summary(): MonthlySummaryResponse {
  const total = addDecimalStrings(expenses.map((tx) => tx.amount))
  const byCategory = CATEGORIES.flatMap(({ id, name }) => {
    const own = expenses.filter((tx) => tx.categoryId === id).map((tx) => tx.amount)
    if (!own.length) return []
    const spent = addDecimalStrings(own)
    return [{
      categoryId: id, categoryName: name, count: own.length, total: spent,
      percentage: ((Number(spent) / Number(total)) * 100).toFixed(2),
    }]
  }).sort((a, b) => Number(b.total) - Number(a.total))
  return { currency: 'MYR', totalSpend: total, paidOut: total, transactionCount: expenses.length, byCategory }
}

const extraction = (): ReceiptExtractionResponse => ({
  extractionId: 'sample-receipt', confidence: 'high', duplicateImageWarning: false, rawOcrText: '',
  extractedData: {
    merchantName: PLACE, currency: 'MYR', total: '23.4000', confidence: 'high',
    paymentMethod: 'cash', fieldsNeedingReview: [], date: new Date().toISOString(),
    lineItems: [
      { name: 'Nasi lemak ayam', qty: '1', unitPrice: '12.5000', lineTotal: '12.5000' },
      { name: 'Teh tarik', qty: '2', unitPrice: '3.2000', lineTotal: '6.4000' },
      { name: 'Roti canai', qty: '2', unitPrice: '2.2500', lineTotal: '4.5000' },
    ],
  },
})

function saveReceipt(request: ConfirmExtractionRequest): TransactionResponse {
  const saved = {
    ...expense('scanned', request.merchantName ?? PLACE, request.categoryId ?? 'Food & Dining', request.amount, request.occurredAt),
    source: 'receipt',
  }
  expenses = [saved, ...expenses]
  return saved
}

function group(): SplitGroupResponse {
  const person = (id: string, displayName: string, me = false) =>
    ({ id, displayName, isOwner: me, isViewer: me, removable: false })
  const bill = (billId: string, merchantName: string, totalAmount: string, paidByMemberId: string) => ({
    billId, merchantName, totalAmount, paidByMemberId, claimedTotal: totalAmount, discountAmount: '0.0000',
    createdAt: daysAgo(2), expiresAt: new Date(Date.now() + 86_400_000).toISOString(), shareToken: billId, status: 'open',
  })
  return {
    id: 'sample', name: 'Penang Weekend', currency: 'MYR', shareToken: 'sample', status: 'open', unclaimedTotal: '0.0000',
    payments: [], viewerUnrecordedShare: '0.0000',
    members: [person('you', useAuthStore().user?.fullName ?? 'You', true), person('mei', 'Mei'), person('arjun', 'Arjun')],
    bills: [bill('stay', 'Homestay', '360.0000', 'you'), bill('dinner', 'Laksa dinner', '84.0000', 'mei')],
    balances: [
      { memberId: 'you', paid: '360.0000', owed: '148.0000', net: '212.0000' },
      { memberId: 'mei', paid: '84.0000', owed: '148.0000', net: '-64.0000' },
      { memberId: 'arjun', paid: '0.0000', owed: '148.0000', net: '-148.0000' },
    ],
    transfers: [
      { fromMemberId: 'arjun', toMemberId: 'you', amount: '148.0000' },
      { fromMemberId: 'mei', toMemberId: 'you', amount: '64.0000' },
    ],
  }
}

const upToDate = { actionRequired: false, currentVersion: '1.0' }
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))

const ANSWERS: Record<string, (body: unknown) => unknown> = {
  'GET /financial-habits': (): { habits: FinancialHabitsResponse } => ({ habits: { createdAt: daysAgo(9), updatedAt: daysAgo(9) } }),
  'GET /legal/status': (): LegalStatusResponse => ({ actionRequired: false, terms: upToDate, privacy: upToDate }),
  'GET /privacy/consents': (): ConsentResponse[] =>
    Object.values(ConsentResponsePurpose).map((purpose) => ({ purpose, granted: true })),
  'GET /gmail/status': () => ({ connected: false, provider: 'google', scopes: [] }),
  'GET /drive/status': () => ({ connected: false }),
  'GET /categories': () => CATEGORIES,
  'GET /transactions': (): TransactionPageResponse => ({ transactions: expenses, hasMore: false }),
  'GET /transactions/summary/monthly': summary,
  'GET /anomalies': () => alerts,
  'POST /anomalies/gadget-alert/resolve': (body) => {
    alerts = alerts.map((item) => ({ ...item, status: (body as { status: AnomalyAlertResponse['status'] }).status }))
    return alerts[0]
  },
  'GET /merchants/categorise': (): CategorisationResult => ({
    categoryId: 'Food & Dining', merchantName: PLACE, source: 'SEMANTIC_SIMILARITY',
    confidence: 'HIGH', isAutomaticCategory: false, personalised: false,
  }),
  // Long enough to see what a real scan looks like.
  'POST /receipt/upload': () => wait(1_800).then(extraction),
  'POST /receipt/confirm': (body) => saveReceipt(body as ConfirmExtractionRequest),
  'GET /split-groups': (): SplitGroupSummaryResponse[] => [{
    id: 'sample', name: 'Penang Weekend', currency: 'MYR', memberCount: 3, billCount: 2, status: 'open', createdAt: daysAgo(3),
  }],
  'GET /split-groups/sample': group,
}
// Lists with nothing in them. Anything else the walkthrough doesn't use fails like a missing page.
const EMPTY = new Set(['/usage', '/review', '/insights', '/bills', '/payment-qr-profiles'])

export async function answerFromSample<T>({ method = 'GET', url = '', data }: AxiosRequestConfig): Promise<T> {
  const answer = ANSWERS[`${method.toUpperCase()} ${url}`]
  if (answer) return { data: await answer(data) } as T
  if (method.toUpperCase() === 'GET' && EMPTY.has(url)) return { data: [] } as T
  throw { response: { status: 404, data: { error: { message: "This isn't part of the sample account." } } } }
}

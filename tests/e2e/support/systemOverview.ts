import type { SystemOverviewResponse } from '../../../src/api/generated/model'

const requests = [310, 420, 388, 512, 640, 205, 180, 734, 810, 905, 860, 1020, 1130, 1240]

export const systemOverview: SystemOverviewResponse = {
  runningSince: '2026-12-25T03:10:00Z',
  accounts: { approved: 6, waiting: 2, joinedThisWeek: 1 },
  days: requests.map((count, index) => ({
    day: `2026-12-${13 + index}`,
    requests: count,
    refused: Math.round(count / 40),
    failed: index === 13 ? 2 : index === 7 ? 5 : 0,
  })),
  routes: [
    { method: 'GET', route: '/transactions/summary/monthly', requests: 2140, failed: 0, averageMs: 38 },
    { method: 'GET', route: '/bills/{id}', requests: 980, failed: 0, averageMs: 24 },
    { method: 'PATCH', route: '/bills/{id}/items', requests: 412, failed: 0, averageMs: 41 },
    { method: 'POST', route: '/auth/refresh', requests: 366, failed: 0, averageMs: 19 },
    { method: 'POST', route: '/receipt/upload', requests: 61, failed: 5, averageMs: 4210 },
    { method: 'GET', route: '<unmatched>', requests: 44, failed: 0, averageMs: 3 },
  ],
  services: [
    { provider: 'gemini', operation: 'receipt', calls: 58, failed: 2, averageMs: 2310 },
    { provider: 'google-vision', operation: 'ocr', calls: 61, failed: 3, averageMs: 940 },
  ],
  errors: [
    {
      times: 7, lastAt: '2026-12-26T09:12:00Z', source: 'POST /receipt/upload', status: 503,
      errorType: 'ServiceException: ReadTimeoutException', location: 'GoogleVisionOcrProvider.kt:88',
      lastRequestId: '5f0c1d2e-7a41-4c1b-9d3e-2b8f6a90c714',
    },
    {
      times: 1, lastAt: '2026-12-25T14:40:00Z', source: 'AzureEmailClient', message: 'Could not send …',
      errorType: 'WebClientRequestException: ConnectTimeoutException', location: 'AzureEmailClient.kt:71',
    },
    {
      times: 2, lastAt: '2026-12-20T03:05:00Z', source: 'GET /insights/latest', status: 500,
      errorType: 'DataAccessResourceFailureException', location: 'InsightRepository.kt:42',
      lastRequestId: '91be40c7-02d5-4e60-8f17-6c3ad5e1f208',
    },
  ],
}

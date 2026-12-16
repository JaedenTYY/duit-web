import { CONFIG } from '@/config'
import { refreshSessionSingleFlight } from '@/lib/sessionCoordinator'

export async function observeOwnerBill(
  id: string, token: string, signal: AbortSignal, refreshSnapshot: () => Promise<unknown>
) {
  while (!signal.aborted) {
    const connection = new AbortController()
    const abortConnection = () => connection.abort()
    signal.addEventListener('abort', abortConnection, { once: true })
    const deadline = window.setTimeout(abortConnection, 30_000)
    try {
      const response = await fetch(`${CONFIG.API_BASE_URL}/bills/${encodeURIComponent(id)}/events`, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        credentials: 'include',
        signal: connection.signal,
      })
      if (response.status === 401) {
        await refreshSessionSingleFlight().catch(() => undefined)
        return
      }
      if (response.status === 403 || response.status === 404) return
      if (!response.ok || !response.body ||
          !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        throw new Error('Bill updates unavailable')
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read()
          if (done) break
          const frames = (pending + decoder.decode(value, { stream: true })).split(/\r?\n\r?\n/)
          pending = frames.pop() ?? ''
          if (pending.length > 4_096) throw new Error('Bill update frame exceeded the size limit')
          if (frames.some(frame => /(?:^|\n)event: ?bill-updated(?:\r?\n|$)/.test(frame))) {
            await refreshSnapshot().catch(() => undefined)
          }
        }
      } finally {
        await reader.cancel().catch(() => undefined)
      }
    } catch {
      if (!signal.aborted) await refreshSnapshot().catch(() => undefined)
    } finally {
      window.clearTimeout(deadline)
      signal.removeEventListener('abort', abortConnection)
    }
    if (!signal.aborted) await new Promise(resolve => window.setTimeout(resolve, 1_000))
  }
}

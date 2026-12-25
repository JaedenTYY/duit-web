import { CONFIG } from '@/config'
import { refreshSessionSingleFlight } from '@/lib/sessionCoordinator'

const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))

/**
 * Refreshes at once, then at most every two seconds however many changes arrive, and always once more after the last one.
 * A whole table on one Wi-Fi shares one allowance, so everyone's page reloading on every tap would use it up.
 */
function spacedOut(signal: AbortSignal, refresh: () => Promise<unknown>) {
  let busy = false
  let changed = false
  return async () => {
    changed = true
    if (busy) return
    busy = true
    while (changed && !signal.aborted) {
      changed = false
      await refresh().catch(() => undefined)
      await wait(2_000)
    }
    busy = false
  }
}

/** Keeps an open page of a bill up to date until aborted. The owner's stream needs their token; a guest's needs only the link. */
export async function observeBill(
  path: string, token: string | null, signal: AbortSignal, refreshSnapshot: () => Promise<unknown>
) {
  const refresh = spacedOut(signal, refreshSnapshot)
  while (!signal.aborted) {
    const connection = new AbortController()
    const abortConnection = () => connection.abort()
    signal.addEventListener('abort', abortConnection, { once: true })
    const deadline = window.setTimeout(abortConnection, 30_000)
    try {
      const response = await fetch(`${CONFIG.API_BASE_URL}${path}`, {
        headers: { Accept: 'text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: 'include',
        signal: connection.signal,
      })
      if (response.status === 401) {
        if (token) await refreshSessionSingleFlight().catch(() => undefined)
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
          if (frames.some(frame => /(?:^|\n)event: ?bill-updated(?:\r?\n|$)/.test(frame))) void refresh()
        }
      } finally {
        await reader.cancel().catch(() => undefined)
      }
    } catch {
      if (!signal.aborted) void refresh()
    } finally {
      window.clearTimeout(deadline)
      signal.removeEventListener('abort', abortConnection)
    }
    if (!signal.aborted) await wait(1_000)
  }
}

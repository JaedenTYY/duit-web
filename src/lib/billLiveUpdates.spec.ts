import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { observeOwnerBill } from './billLiveUpdates'

const refreshSession = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/sessionCoordinator', () => ({ refreshSessionSingleFlight: refreshSession }))

function stream(chunks: string[]) {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    start(controller) {
      chunks.forEach(chunk => controller.enqueue(encoder.encode(chunk)))
      controller.close()
    },
  }), { headers: { 'content-type': 'text/event-stream' } })
}

describe('observeOwnerBill', () => {
  const fetchMock = vi.fn<typeof fetch>()
  let live: AbortController

  beforeEach(() => {
    live = new AbortController()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    fetchMock.mockReset()
    refreshSession.mockClear()
  })

  it('refreshes once per bill-updated event, even when a frame arrives in pieces', async () => {
    fetchMock.mockResolvedValueOnce(stream([
      ': ping\n\n',
      'event: bill-upd',
      'ated\ndata: {}\n\nevent: other\n\n',
      'event: bill-updated\r\n\r\n',
    ]))
    const refresh = vi.fn(async () => {
      if (refresh.mock.calls.length === 2) live.abort()
    })

    await observeOwnerBill('bill/1', 'token', live.signal, refresh)

    expect(refresh).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toContain('/bills/bill%2F1/events')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token')
  })

  it('stops and renews the session when the login has expired', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
    const refresh = vi.fn(async () => undefined)

    await observeOwnerBill('bill-1', 'old', live.signal, refresh)

    expect(refreshSession).toHaveBeenCalledOnce()
    expect(refresh).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it.each([403, 404])('stops for good when the bill is gone or not yours (%i)', async status => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }))

    await observeOwnerBill('bill-1', 'token', live.signal, vi.fn())

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(refreshSession).not.toHaveBeenCalled()
  })

  it('reloads the bill and reconnects a second later after a broken stream', async () => {
    vi.useFakeTimers()
    fetchMock
      .mockResolvedValueOnce(new Response('oops', { status: 503 }))
      .mockResolvedValueOnce(new Response('{}', { headers: { 'content-type': 'application/json' } }))
      .mockImplementationOnce(async () => {
        live.abort()
        return new Response(null, { status: 404 })
      })
    const refresh = vi.fn(async () => undefined)

    const done = observeOwnerBill('bill-1', 'token', live.signal, refresh)
    await vi.advanceTimersByTimeAsync(999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_001)
    await done

    expect(fetchMock).toHaveBeenCalledTimes(3)
    // The 503 and the non-stream reply each mean "we may have missed an update", so reload.
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('drops a frame that never ends instead of buffering it forever', async () => {
    vi.useFakeTimers()
    fetchMock
      .mockResolvedValueOnce(stream(['data: ' + 'x'.repeat(5_000)]))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    const refresh = vi.fn(async () => undefined)

    const done = observeOwnerBill('bill-1', 'token', live.signal, refresh)
    await vi.advanceTimersByTimeAsync(1_000)
    await done

    expect(refresh).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does nothing once the page has closed', async () => {
    live.abort()

    await observeOwnerBill('bill-1', 'token', live.signal, vi.fn())

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

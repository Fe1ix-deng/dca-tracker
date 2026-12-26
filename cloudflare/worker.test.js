import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearQuoteCache } from './quotes.js'
import worker from './worker.js'

describe('Cloudflare Worker', () => {
  afterEach(() => {
    clearQuoteCache()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('fetches normalized multi-symbol quotes directly from Twelve Data and caches repeated requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ price: '92.19' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ price: '36' }), { status: 200 }))

    const request = new Request('https://dca.020023.xyz/api/quotes?symbols=qld,IBIT,QLD', {
      headers: { cookie: 'private=1' },
    })
    const firstResponse = await worker.fetch(request, { TWELVE_DATA_API_KEY: 'test-key' })

    expect(firstResponse.status).toBe(200)
    expect(firstResponse.headers.get('Cache-Control')).toContain('s-maxage=60')
    const firstBody = await firstResponse.json()
    expect(firstBody.quotes).toEqual({
      QLD: { price: 92.19 },
      IBIT: { price: 36 },
    })
    expect(typeof firstBody.asOf).toBe('string')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0][0]).toBe('https://api.twelvedata.com/price?symbol=QLD&apikey=test-key')
    expect(fetchSpy.mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) })
    expect(fetchSpy.mock.calls[1][0]).toBe('https://api.twelvedata.com/price?symbol=IBIT&apikey=test-key')

    const secondResponse = await worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes?symbols=QLD,IBIT'),
      { TWELVE_DATA_API_KEY: 'test-key' },
    )
    expect(secondResponse.status).toBe(200)
    expect((await secondResponse.json()).quotes).toEqual(firstBody.quotes)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('preserves upstream quote precision instead of rounding to two decimals', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ price: '12.3456' }), { status: 200 }),
    )

    const response = await worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes?symbols=600519'),
      { TWELVE_DATA_API_KEY: 'test-key' },
    )

    expect(response.status).toBe(200)
    expect((await response.json()).quotes).toEqual({ 600519: { price: 12.3456 } })
  })

  it('returns 503 without calling upstream when TWELVE_DATA_API_KEY is missing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const response = await worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes?symbols=SPY'),
      { VITE_TWELVE_DATA_KEY: 'legacy-key' },
    )

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: '行情服务未配置。' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('rejects empty, malformed, or excessive symbol lists with 400 before calling upstream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const env = { TWELVE_DATA_API_KEY: 'test-key' }

    const missingResponse = await worker.fetch(new Request('https://dca.020023.xyz/api/quotes'), env)
    expect(missingResponse.status).toBe(400)
    expect(await missingResponse.json()).toEqual({ error: '请提供至少一个 ticker。' })

    const badResponse = await worker.fetch(new Request('https://dca.020023.xyz/api/quotes?symbols=bad/ticker'), env)
    expect(badResponse.status).toBe(400)
    expect(await badResponse.json()).toEqual({ error: 'ticker 格式或数量无效。' })

    const tooMany = Array.from({ length: 21 }, (_, index) => `SYM${index}`).join(',')
    const overflowResponse = await worker.fetch(new Request(`https://dca.020023.xyz/api/quotes?symbols=${tooMany}`), env)
    expect(overflowResponse.status).toBe(400)
    expect(await overflowResponse.json()).toEqual({ error: 'ticker 格式或数量无效。' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('aborts upstream fetch on timeout and leaves no dangling timers', async () => {
    vi.useFakeTimers()
    let capturedSignal
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, options) => {
      capturedSignal = options?.signal
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          const error = new Error('The operation was aborted')
          error.name = 'AbortError'
          reject(error)
        })
      })
    })

    const pending = worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes?symbols=QLD'),
      { TWELVE_DATA_API_KEY: 'test-key' },
    )

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(capturedSignal).toBeInstanceOf(AbortSignal)
    expect(capturedSignal.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(5000)
    const response = await pending

    expect(capturedSignal.aborted).toBe(true)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: '行情服务暂时不可用。' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears timeout timer when upstream responds before deadline', async () => {
    vi.useFakeTimers()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ price: '123.45' }), { status: 200 }),
    )

    const response = await worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes?symbols=QLD'),
      { TWELVE_DATA_API_KEY: 'test-key' },
    )

    expect(response.status).toBe(200)
    expect((await response.json()).quotes).toEqual({ QLD: { price: 123.45 } })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('maps upstream non-2xx and invalid JSON responses to a safe 502 error', async () => {
    const env = { TWELVE_DATA_API_KEY: 'test-key' }
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'rate limit' }), { status: 429 }))
      .mockResolvedValueOnce(new Response('not-json', { status: 200 }))

    const non2xx = await worker.fetch(new Request('https://dca.020023.xyz/api/quotes?symbols=QLD'), env)
    expect(non2xx.status).toBe(502)
    expect(await non2xx.json()).toEqual({ error: '行情服务暂时不可用。' })

    const invalidJson = await worker.fetch(new Request('https://dca.020023.xyz/api/quotes?symbols=VOO'), env)
    expect(invalidJson.status).toBe(502)
    expect(await invalidJson.json()).toEqual({ error: '行情服务暂时不可用。' })
  })

  it('rejects non-GET quote requests with 405 and Allow header', async () => {
    const response = await worker.fetch(
      new Request('https://dca.020023.xyz/api/quotes', { method: 'POST' }),
      { TWELVE_DATA_API_KEY: 'test-key' },
    )
    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
    expect(await response.json()).toEqual({ error: '只支持 GET 请求。' })
  })

  it('routes non-quote page requests to the static ASSETS binding', async () => {
    const request = new Request('https://dca.020023.xyz/faq')
    const assets = { fetch: vi.fn().mockResolvedValue(new Response('FAQ')) }
    const response = await worker.fetch(request, { ASSETS: assets })

    expect(await response.text()).toBe('FAQ')
    expect(assets.fetch).toHaveBeenCalledWith(request)
  })
})

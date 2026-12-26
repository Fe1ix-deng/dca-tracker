import { afterEach, describe, expect, it, vi } from 'vitest'
import handler, { clearQuoteCache } from './quotes'

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
  }
}

describe('quotes API', () => {
  const originalApiKey = process.env.TWELVE_DATA_API_KEY
  const originalLegacyApiKey = process.env.VITE_TWELVE_DATA_KEY

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.TWELVE_DATA_API_KEY
    } else {
      process.env.TWELVE_DATA_API_KEY = originalApiKey
    }

    if (originalLegacyApiKey === undefined) {
      delete process.env.VITE_TWELVE_DATA_KEY
    } else {
      process.env.VITE_TWELVE_DATA_KEY = originalLegacyApiKey
    }
    clearQuoteCache()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('returns normalized quotes and caches repeated symbol requests', async () => {
    process.env.TWELVE_DATA_API_KEY = 'test-key'
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ json: async () => ({ price: '92.19' }) })
      .mockResolvedValueOnce({ json: async () => ({ price: '36' }) })
    const request = { method: 'GET', query: { symbols: 'qld,IBIT,QLD' } }
    const firstResponse = createResponse()

    await handler(request, firstResponse)

    expect(firstResponse.statusCode).toBe(200)
    expect(firstResponse.body.quotes).toEqual({
      QLD: { price: 92.19 },
      IBIT: { price: 36 },
    })
    expect(firstResponse.headers['Cache-Control']).toContain('s-maxage=60')

    const secondResponse = createResponse()
    await handler(request, secondResponse)

    expect(secondResponse.body.quotes).toEqual(firstResponse.body.quotes)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('preserves provider precision instead of forcing two decimals', async () => {
    process.env.TWELVE_DATA_API_KEY = 'test-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: async () => ({ price: '12.3456' }),
    })
    const response = createResponse()

    await handler({ method: 'GET', query: { symbols: '600519' } }, response)

    expect(response.statusCode).toBe(200)
    expect(response.body.quotes).toEqual({ '600519': { price: 12.3456 } })
  })

  it('returns a configuration error without calling the provider', async () => {
    delete process.env.TWELVE_DATA_API_KEY
    delete process.env.VITE_TWELVE_DATA_KEY
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const response = createResponse()

    await handler({ method: 'GET', query: { symbols: 'QLD' } }, response)

    expect(response.statusCode).toBe(503)
    expect(response.body).toEqual({ error: '行情服务未配置。' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('does not use the legacy Vite variable', async () => {
    delete process.env.TWELVE_DATA_API_KEY
    process.env.VITE_TWELVE_DATA_KEY = 'legacy-key'
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const response = createResponse()

    await handler({ method: 'GET', query: { symbols: 'QLD' } }, response)

    expect(response.statusCode).toBe(503)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('passes AbortSignal to fetch, aborts on timeout, and leaves no dangling timers', async () => {
    vi.useFakeTimers()
    process.env.TWELVE_DATA_API_KEY = 'test-key'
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
    const response = createResponse()
    const pending = handler({ method: 'GET', query: { symbols: 'QLD' } }, response)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(capturedSignal).toBeInstanceOf(AbortSignal)
    expect(capturedSignal.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(5000)
    await pending

    expect(capturedSignal.aborted).toBe(true)
    expect(response.statusCode).toBe(502)
    expect(response.body).toEqual({ error: '行情服务暂时不可用。' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears timeout timer when provider responds before deadline', async () => {
    vi.useFakeTimers()
    process.env.TWELVE_DATA_API_KEY = 'test-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ price: '123.45' }),
    })
    const response = createResponse()

    await handler({ method: 'GET', query: { symbols: 'QLD' } }, response)

    expect(response.statusCode).toBe(200)
    expect(response.body.quotes).toEqual({ QLD: { price: 123.45 } })
    expect(vi.getTimerCount()).toBe(0)
  })
})

it('rejects invalid or excessive ticker lists before provider calls', async () => {
  process.env.TWELVE_DATA_API_KEY = 'test-key'
  const fetchSpy = vi.spyOn(globalThis, 'fetch')
  const response = createResponse()
  await handler({ method: 'GET', query: { symbols: 'bad/ticker' } }, response)
  expect(response.statusCode).toBe(400)
  expect(fetchSpy).not.toHaveBeenCalled()
})

it('maps provider non-2xx responses to a safe upstream error', async () => {
  process.env.TWELVE_DATA_API_KEY = 'test-key'
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 429, json: async () => ({ message: 'rate limit' }) })
  const response = createResponse()
  await handler({ method: 'GET', query: { symbols: 'QLD' } }, response)
  expect(response.statusCode).toBe(502)
  expect(response.body).toEqual({ error: '行情服务暂时不可用。' })
})

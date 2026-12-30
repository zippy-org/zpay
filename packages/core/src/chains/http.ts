export class ChainRequestError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = 'ChainRequestError'
  }
}

type FetchOptions = { method?: string; headers?: Record<string, string>; body?: unknown; timeoutMs?: number; retries?: number }

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** JSON fetch with timeout and retries on network errors, 429 and 5xx. */
export const fetchJson = async <T = unknown>(url: string, options: FetchOptions = {}): Promise<T> => {
  const { method = options.body === undefined ? 'GET' : 'POST', headers = {}, body, timeoutMs = 15_000, retries = 3 } = options
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        method,
        headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.status === 429 || response.status >= 500) throw new ChainRequestError(`HTTP ${response.status} from ${new URL(url).host}`, response.status)
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new ChainRequestError(`HTTP ${response.status} from ${new URL(url).host}: ${text.slice(0, 200)}`, response.status)
      }
      const text = await response.text()
      return (text ? JSON.parse(text) : null) as T
    } catch (error) {
      lastError = error
      const status = error instanceof ChainRequestError ? error.status : undefined
      const retryable = status === undefined || status === 429 || status >= 500
      if (!retryable || attempt === retries) break
      // rate limits deserve a longer pause than transient network errors
      await sleep((status === 429 ? 1_500 : 400) * 2 ** attempt)
    }
  }
  throw lastError instanceof Error ? lastError : new ChainRequestError(String(lastError))
}

let rpcId = 0

export const jsonRpc = async <T = unknown>(url: string, method: string, params: unknown = [], headers: Record<string, string> = {}): Promise<T> => {
  const response = await fetchJson<{ result?: T; error?: { code: number; message: string } }>(url, {
    body: { jsonrpc: '2.0', id: ++rpcId, method, params },
    headers,
  })
  if (response?.error) throw new ChainRequestError(`${method}: ${response.error.message}`)
  return response?.result as T
}

/** JSON-RPC batch; returns results in request order (null for errored entries). */
/** Endpoints that refused batches (some public RPCs cap batch size at 1): use single calls for them. */
const noBatch = new Set<string>()

const singleCalls = async <T>(url: string, calls: Array<{ method: string; params: unknown }>, headers: Record<string, string>): Promise<Array<T | null>> => {
  const results: Array<T | null> = []
  // small concurrency keeps public endpoints happy
  for (let index = 0; index < calls.length; index += 4) {
    const chunk = calls.slice(index, index + 4)
    // like a batch: an RPC-level error becomes null, transport errors (HTTP 429/5xx…) propagate
    results.push(...(await Promise.all(chunk.map(call => jsonRpc<T>(url, call.method, call.params as unknown[], headers).catch(error => (error instanceof ChainRequestError && error.status === undefined ? null : Promise.reject(error)))))))
  }
  return results
}

export const jsonRpcBatch = async <T = unknown>(url: string, calls: Array<{ method: string; params: unknown }>, headers: Record<string, string> = {}): Promise<Array<T | null>> => {
  if (calls.length === 0) return []
  if (calls.length === 1 || noBatch.has(url)) return singleCalls<T>(url, calls, headers)
  const base = ++rpcId * 10_000
  let response: Array<{ id: number; result?: T; error?: unknown }>
  try {
    response = await fetchJson<Array<{ id: number; result?: T; error?: unknown }>>(url, {
      body: calls.map((call, index) => ({ jsonrpc: '2.0', id: base + index, method: call.method, params: call.params })),
      headers,
    })
  } catch (error) {
    if (error instanceof ChainRequestError && [400, 403, 413].includes(error.status ?? 0) && /batch/i.test(error.message)) {
      noBatch.add(url)
      return singleCalls<T>(url, calls, headers)
    }
    throw error
  }
  const byId = new Map((Array.isArray(response) ? response : []).map(entry => [entry.id, entry]))
  return calls.map((_, index) => {
    const entry = byId.get(base + index)
    return entry && entry.error === undefined ? ((entry.result ?? null) as T | null) : null
  })
}

export const timed = async <T>(fn: () => Promise<T>): Promise<{ value: T; ms: number }> => {
  const start = Date.now()
  const value = await fn()
  return { value, ms: Date.now() - start }
}

export const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

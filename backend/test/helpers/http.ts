import type { FastifyInstance } from 'fastify'
import { buildApp, type BuildAppOptions } from '../../src/app.js'

export interface TestResponse<T = unknown> {
  status: number
  headers: Headers
  body: T
}

export interface TestRequestOptions {
  method?: string
  headers?: Record<string, string>
  /** Raw request body, for example malformed JSON or a non-object JSON value. */
  body?: string
  /** JSON request body, serialized and sent with content-type application/json. */
  json?: unknown
}

export interface TestApp {
  readonly app: FastifyInstance
  readonly baseUrl: string
  request<T = unknown>(path: string, options?: TestRequestOptions): Promise<TestResponse<T>>
  close(): Promise<void>
}

/**
 * Starts a fresh real Fastify app on 127.0.0.1:0 for HTTP API tests.
 * Call it in beforeEach (and close in afterEach) so each test gets its own
 * app instance, in-memory store, and injected clock.
 */
export async function startTestApp(options: BuildAppOptions = {}): Promise<TestApp> {
  const app = buildApp(options)
  await app.listen({ host: '127.0.0.1', port: 0 })

  const address = app.server.address()
  if (!address || typeof address === 'string') {
    await app.close()
    throw new Error('Server is not listening on a TCP port')
  }

  const baseUrl = `http://127.0.0.1:${address.port}`

  return {
    app,
    baseUrl,
    async request<T = unknown>(
      path: string,
      requestOptions: TestRequestOptions = {},
    ): Promise<TestResponse<T>> {
      if (requestOptions.body !== undefined && requestOptions.json !== undefined) {
        throw new Error('Test request must use either "body" or "json", not both')
      }

      const headers = new Headers(requestOptions.headers)
      const init: RequestInit = {
        method: requestOptions.method ?? 'GET',
        headers,
      }

      if (requestOptions.json !== undefined) {
        init.body = JSON.stringify(requestOptions.json)
        if (!headers.has('content-type')) {
          headers.set('content-type', 'application/json')
        }
      } else if (requestOptions.body !== undefined) {
        init.body = requestOptions.body
      }

      const response = await fetch(`${baseUrl}${path}`, init)
      const text = await response.text()
      const contentType = response.headers.get('content-type') ?? ''

      let body: unknown
      if (text.length > 0) {
        body = contentType.includes('application/json') ? JSON.parse(text) : text
      }

      return {
        status: response.status,
        headers: response.headers,
        body: body as T,
      }
    },
    async close() {
      await app.close()
    },
  }
}

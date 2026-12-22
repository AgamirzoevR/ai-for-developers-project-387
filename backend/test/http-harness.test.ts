import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './helpers/http.js'

describe('HTTP API test harness', () => {
  let api: TestApp

  beforeEach(async () => {
    api = await startTestApp()
  })

  afterEach(async () => {
    await api.close()
  })

  it('serves the real Fastify app over HTTP on a loopback ephemeral port', async () => {
    expect(api.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(Number(new URL(api.baseUrl).port)).toBeGreaterThan(0)

    const response = await api.request<{ status: string }>('/health')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('returns status, headers and parsed JSON body for error responses too', async () => {
    const response = await api.request('/missing')

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toMatchObject({ statusCode: 404 })
  })

  it('starts an independent app and store for every started test server', async () => {
    const second = await startTestApp()

    try {
      expect(second.baseUrl).not.toBe(api.baseUrl)
      expect(second.app).not.toBe(api.app)
      expect(second.app.store).not.toBe(api.app.store)

      api.app.store.meetingTypes.set('only-in-first', {
        id: 'only-in-first',
        title: 'First',
        description: '',
        durationMinutes: 15,
      })

      expect(second.app.store.meetingTypes.size).toBe(0)
    } finally {
      await second.close()
    }
  })

  it('passes buildApp options such as an injected clock through to the app', async () => {
    const fixed = new Date('2026-12-21T05:00:00Z')
    const withClock = await startTestApp({ now: () => fixed })

    try {
      expect(withClock.app.now()).toBe(fixed)
      const response = await withClock.request('/health')
      expect(response.status).toBe(200)
    } finally {
      await withClock.close()
    }
  })
})

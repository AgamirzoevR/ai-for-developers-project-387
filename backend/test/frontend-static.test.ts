import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestApp, type TestApp } from './helpers/http.js'

const indexHtml =
  '<!doctype html><html><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>'

describe('frontend static serving', () => {
  let distDir: string
  let api: TestApp

  beforeAll(async () => {
    distDir = mkdtempSync(path.join(tmpdir(), 'cal-com-frontend-'))
    mkdirSync(path.join(distDir, 'assets'))
    writeFileSync(path.join(distDir, 'index.html'), indexHtml)
    writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("ok")')
    writeFileSync(
      path.join(distDir, 'favicon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    )

    api = await startTestApp({ frontendDistDir: distDir })
  })

  afterAll(async () => {
    await api.close()
    rmSync(distDir, { recursive: true, force: true })
  })

  it.each(['/', '/book', '/book/consultation-60', '/owner', '/unknown/page'])(
    'returns index.html for page path %s',
    async (pathname) => {
      const response = await api.request(pathname)

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toContain('text/html')
      expect(response.body).toBe(indexHtml)
    },
  )

  it('serves built static files with their content type', async () => {
    const script = await api.request('/assets/app.js')
    expect(script.status).toBe(200)
    expect(script.headers.get('content-type')).toContain('javascript')
    expect(script.body).toBe('console.log("ok")')

    const favicon = await api.request('/favicon.svg')
    expect(favicon.status).toBe(200)
    expect(favicon.headers.get('content-type')).toContain('image/svg+xml')
    expect(favicon.body).toBe('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
  })

  it('returns 404 for missing build files instead of index.html', async () => {
    const response = await api.request('/assets/missing.js')

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).not.toBe(indexHtml)
  })

  it.each(['/api', '/api/unknown', '/api/meeting-types/missing'])(
    'does not fall back to index.html for API path %s',
    async (pathname) => {
      const response = await api.request(pathname)

      expect(response.status).toBe(404)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(response.body).not.toBe(indexHtml)
    },
  )

  it('keeps GET /health as JSON and does not fall back for other methods', async () => {
    const health = await api.request('/health')
    expect(health.status).toBe(200)
    expect(health.body).toEqual({ status: 'ok' })

    const post = await api.request('/health', { method: 'POST' })
    expect(post.status).toBe(404)
    expect(post.headers.get('content-type')).toContain('application/json')
    expect(post.body).not.toBe(indexHtml)
  })
})

import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'

describe('smoke', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    app = buildApp()
    await app.listen({ port: 0, host: '127.0.0.1' })
  })

  afterAll(async () => {
    await app.close()
  })

  it('starts and responds to a request', async () => {
    const address = app.server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Server is not listening on a TCP port')
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/health`)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ status: 'ok' })
  })
})

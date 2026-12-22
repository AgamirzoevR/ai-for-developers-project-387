import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify'
import { invalidRequestError } from './errors.js'
import { registerFrontendStatic } from './frontend-static.js'
import { registerMeetingTypeRoutes } from './meeting-types.js'
import { registerReservationRoutes } from './reservations.js'
import { createInMemoryStore, type Store } from './store.js'

export type Clock = () => Date

export interface BuildAppOptions extends FastifyServerOptions {
  now?: Clock
  frontendDistDir?: string
}

declare module 'fastify' {
  interface FastifyInstance {
    now: Clock
    store: Store
  }
}

const systemClock: Clock = () => new Date()

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const { now = systemClock, frontendDistDir, ...fastifyOptions } = options
  const app = Fastify(fastifyOptions)

  app.decorate('now', now)
  app.decorate('store', createInMemoryStore())

  app.setErrorHandler((error, _request, reply) => {
    if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      error.code.startsWith('FST_ERR_CTP_')
    ) {
      return reply.code(400).send(invalidRequestError())
    }
    return reply.send(error)
  })

  app.get('/health', async () => ({ status: 'ok' }))
  registerMeetingTypeRoutes(app)
  registerReservationRoutes(app)
  if (frontendDistDir !== undefined) {
    registerFrontendStatic(app, frontendDistDir)
  }

  return app
}

import { existsSync } from 'node:fs'
import path from 'node:path'
import fastifyStatic from '@fastify/static'
import type { FastifyInstance } from 'fastify'

function pathnameFromUrl(url: string): string {
  const queryIndex = url.indexOf('?')
  return queryIndex === -1 ? url : url.slice(0, queryIndex)
}

function isApiOrHealthPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/health'
  )
}

function looksLikeFile(pathname: string): boolean {
  const lastSegment = pathname.split('/').pop() ?? ''
  return path.extname(lastSegment) !== ''
}

export function registerFrontendStatic(
  app: FastifyInstance,
  rootDir: string,
): void {
  if (!existsSync(path.join(rootDir, 'index.html'))) {
    return
  }

  app.register(fastifyStatic, {
    root: rootDir,
    wildcard: false,
    index: false,
    serveDotFiles: false,
  })

  app.setNotFoundHandler((request, reply) => {
    const pathname = pathnameFromUrl(request.url)

    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      !isApiOrHealthPath(pathname) &&
      !looksLikeFile(pathname)
    ) {
      return reply.type('text/html').sendFile('index.html')
    }

    return reply.code(404).send({
      statusCode: 404,
      error: 'Not Found',
      message: `Route ${request.method}:${pathname} not found`,
    })
  })
}

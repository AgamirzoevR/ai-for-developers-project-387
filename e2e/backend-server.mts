import { buildApp } from '../backend/src/app.js'
import { FIXED_NOW_ISO } from './fixed-now.js'

const port = Number(process.env.E2E_BACKEND_PORT ?? '3101')
const host = '127.0.0.1'
const fixedNow = new Date(process.env.E2E_FIXED_NOW ?? FIXED_NOW_ISO)

if (!Number.isInteger(port) || Number.isNaN(fixedNow.getTime())) {
  throw new Error('Invalid e2e backend configuration')
}

const app = buildApp({
  now: () => fixedNow,
  logger: false,
})

process.once('SIGINT', () => {
  void app.close().then(() => process.exit(0))
})
process.once('SIGTERM', () => {
  void app.close().then(() => process.exit(0))
})

try {
  await app.listen({ port, host })
} catch (error) {
  console.error(error)
  process.exit(1)
}

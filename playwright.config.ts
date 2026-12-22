import { defineConfig } from '@playwright/test'
import { FIXED_NOW_ISO } from './e2e/fixed-now'

const host = '127.0.0.1'
const backendPort = 3101
const frontendPort = 5174
const backendUrl = `http://${host}:${backendPort}`
const frontendUrl = `http://${host}:${frontendPort}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: frontendUrl,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @cal-com/backend exec tsx ../e2e/backend-server.mts',
      url: `${backendUrl}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        E2E_BACKEND_PORT: String(backendPort),
        E2E_FIXED_NOW: FIXED_NOW_ISO,
      },
    },
    {
      command: 'pnpm --filter @cal-com/frontend exec vite',
      url: frontendUrl,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        API_PROXY_TARGET: backendUrl,
        E2E_FRONTEND_PORT: String(frontendPort),
      },
    },
  ],
})

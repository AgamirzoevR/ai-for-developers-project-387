import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Inline the small production stylesheet to avoid a render-blocking CSS request on first load.
function inlineCssPlugin(): Plugin {
  return {
    name: 'inline-critical-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html']
      if (htmlAsset?.type !== 'asset') {
        return
      }

      let html = String(htmlAsset.source)
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'asset' || !fileName.endsWith('.css')) {
          continue
        }
        const href = `/${fileName}`
        const linkPattern = new RegExp(
          `\\s*<link[^>]*rel="stylesheet"[^>]*href="${escapeRegExp(href)}"[^>]*>`,
        )
        if (!linkPattern.test(html)) {
          continue
        }
        const css =
          typeof output.source === 'string'
            ? output.source
            : Buffer.from(output.source).toString('utf8')
        html = html.replace(linkPattern, `\n    <style>\n${css}\n    </style>`)
        delete bundle[fileName]
      }
      htmlAsset.source = html
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, [
    'VITE_',
    'API_PROXY_TARGET',
    'E2E_',
  ])
  const apiProxyTarget = env.API_PROXY_TARGET || 'http://127.0.0.1:3100'
  const devServerPort = Number(env.E2E_FRONTEND_PORT ?? 5173)

  return {
    plugins: [react(), tailwindcss(), inlineCssPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: devServerPort,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./test/setup.ts'],
      include: ['test/**/*.test.{ts,tsx}'],
    },
  }
})

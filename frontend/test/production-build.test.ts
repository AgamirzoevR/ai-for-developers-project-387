/// <reference types="node" />

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { describe, expect, it } from 'vitest'

const frontendRoot = path.resolve(import.meta.dirname, '..')

describe('production build', () => {
  it('inlines CSS into index.html without a render-blocking stylesheet link', async () => {
    const outDir = mkdtempSync(path.join(tmpdir(), 'cal-com-production-build-'))

    try {
      await build({
        root: frontendRoot,
        configFile: path.join(frontendRoot, 'vite.config.ts'),
        logLevel: 'silent',
        build: {
          outDir,
          emptyOutDir: true,
        },
      })

      const html = readFileSync(path.join(outDir, 'index.html'), 'utf8')
      expect(html).toContain('<style>')
      expect(html).toContain('--background')
      expect(html).not.toContain('rel="stylesheet"')

      const assetsDir = path.join(outDir, 'assets')
      const cssAssets = existsSync(assetsDir)
        ? readdirSync(assetsDir).filter((file) => file.endsWith('.css'))
        : []
      expect(cssAssets).toEqual([])
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })
})

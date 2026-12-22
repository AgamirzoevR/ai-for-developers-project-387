import path from 'node:path'
import { defineConfig } from '@hey-api/openapi-ts'

export default defineConfig({
  input: path.resolve(import.meta.dirname, './openapi/openapi.yaml'),
  output: {
    path: path.resolve(import.meta.dirname, '../frontend/src/api/generated'),
    clean: true,
  },
  plugins: ['@hey-api/typescript', '@hey-api/sdk'],
})

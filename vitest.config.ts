import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

process.env.TEST_DATABASE_URL ??= 'postgres://balise:balise@localhost:5432/balise_test'

export default defineConfig({
  resolve: {
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url))
    }
  },
  test: {
    include: ['server/**/*.test.ts', 'app/utils/**/*.test.ts', 'shared/**/*.test.ts'],
    globalSetup: ['./test/setup-db.ts'],
    coverage: {
      include: ['server/**/*.ts', 'shared/**/*.ts'],
      exclude: ['**/*.test.ts', 'server/db/migrations/**'],
      reporter: ['text-summary', 'html'],
      thresholds: {
        'server/services/**': { lines: 90, functions: 90, branches: 80 }
      }
    }
  }
})

import { defineConfig } from 'vitest/config'

process.env.TEST_DATABASE_URL ??= 'postgres://balise:balise@localhost:5432/balise_test'

export default defineConfig({
  test: {
    include: ['server/**/*.test.ts'],
    globalSetup: ['./test/setup-db.ts']
  }
})

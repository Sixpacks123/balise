import { resolve } from 'node:path'
import { migrate } from 'drizzle-orm/postgres-js/migrator'

export default defineNitroPlugin((nitroApp) => {
  if (import.meta.dev) {
    return
  }
  const migrations = migrate(useDb(), { migrationsFolder: resolve('server/db/migrations') }).catch((error) => {
    console.error('[db] migration failed', error)
    process.exit(1)
  })
  nitroApp.hooks.hook('request', () => migrations)
})

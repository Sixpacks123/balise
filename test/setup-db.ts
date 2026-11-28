import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { createDb } from '../server/db'

export default async function () {
  const { client, db } = createDb(process.env.TEST_DATABASE_URL!)
  await migrate(db, { migrationsFolder: './server/db/migrations' })
  await client.end()
}

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export function createDb(url: string) {
  const client = postgres(url, { onnotice: () => {} })
  return { client, db: drizzle(client, { schema, casing: 'snake_case' }) }
}

export type Db = ReturnType<typeof createDb>['db']

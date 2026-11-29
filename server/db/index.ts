import type { PgDatabase } from 'drizzle-orm/pg-core'
import { drizzle, type PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export function createDb(url: string) {
  const client = postgres(url, { onnotice: () => {} })
  return { client, db: drizzle(client, { schema, casing: 'snake_case' }) }
}

/** The database or a transaction: a service called inside a transaction joins it. */
export type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Escapes the wildcards of a `LIKE` pattern, so that user input matches literally. */
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}

export function isUniqueViolation(error: unknown) {
  const { code, cause } = error as { code?: string, cause?: { code?: string } }
  return code === '23505' || cause?.code === '23505'
}

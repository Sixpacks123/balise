import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '../db/schema'

let client: postgres.Sql | undefined
let database: ReturnType<typeof createDb> | undefined

function createDb(sql: postgres.Sql) {
  return drizzle(sql, { schema, casing: 'snake_case' })
}

export function usePgClient() {
  client ??= postgres(useRuntimeConfig().databaseUrl)
  return client
}

export function useDb() {
  database ??= createDb(usePgClient())
  return database
}

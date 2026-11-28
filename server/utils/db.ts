import { createDb } from '../db'

let instance: ReturnType<typeof createDb> | undefined

function getInstance() {
  instance ??= createDb(useRuntimeConfig().databaseUrl)
  return instance
}

export function useDb() {
  return getInstance().db
}

export function usePgClient() {
  return getInstance().client
}

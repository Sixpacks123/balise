import { createError, getRouterParams, type RequestEvent } from 'nuxt/server'
import type * as z from 'zod'

export function readValidatedParams<S extends z.ZodType>(event: RequestEvent, schema: S): z.output<S> {
  const result = schema.safeParse(getRouterParams(event, { decode: true }))
  if (!result.success) {
    throw createError({ status: 400, message: 'Invalid route parameters' })
  }
  return result.data
}

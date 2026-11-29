import { createError, type RequestEvent } from 'nuxt/server'
import type * as z from 'zod'

/**
 * readValidatedBody for a JSON body of at most `maxBytes`. The body is read as a stream and stops at the limit,
 * so that a request without Content-Length (chunked) cannot go beyond it either.
 */
export async function readLimitedBody<S extends z.ZodType>(event: RequestEvent, schema: S, maxBytes: number): Promise<z.output<S>> {
  const tooLarge = () => createError({ status: 413, message: `Request body is larger than ${maxBytes} bytes` })
  if (Number(event.req.headers.get('content-length') ?? 0) > maxBytes) {
    throw tooLarge()
  }
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = event.req.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw tooLarge()
    }
    chunks.push(value)
  }
  let body: unknown
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw createError({ status: 400, message: 'Invalid JSON body' })
  }
  const result = schema.safeParse(body)
  if (!result.success) {
    throw createError({ status: 400, message: 'Validation failed', data: { issues: result.error.issues } })
  }
  return result.data
}

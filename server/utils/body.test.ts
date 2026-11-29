import type { RequestEvent } from 'nuxt/server'
import { describe, expect, it } from 'vitest'
import * as z from 'zod'
import { readLimitedBody } from './body'

const schema = z.object({ text: z.string() })

function eventOf(body: string, chunked = false) {
  const bytes = new TextEncoder().encode(body)
  const req = chunked
    ? new Request('http://localhost/', {
        method: 'POST',
        body: new ReadableStream({
          start(controller) {
            for (let i = 0; i < bytes.length; i += 4) controller.enqueue(bytes.slice(i, i + 4))
            controller.close()
          }
        }),
        duplex: 'half'
      } as RequestInit)
    : new Request('http://localhost/', { method: 'POST', body, headers: { 'content-length': String(bytes.length) } })
  return { req } as RequestEvent
}

describe('readLimitedBody', () => {
  it('reads and validates a JSON body within the limit', async () => {
    expect(await readLimitedBody(eventOf('{"text":"été"}'), schema, 100)).toEqual({ text: 'été' })
    expect(await readLimitedBody(eventOf('{"text":"été"}', true), schema, 100)).toEqual({ text: 'été' })
  })

  it('refuses a body over the limit, with or without Content-Length', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(50) })
    await expect(readLimitedBody(eventOf(body), schema, 40)).rejects.toMatchObject({ status: 413 })
    await expect(readLimitedBody(eventOf(body, true), schema, 40)).rejects.toMatchObject({ status: 413 })
  })

  it('refuses invalid JSON and an invalid body with 400', async () => {
    await expect(readLimitedBody(eventOf('{"text":'), schema, 100)).rejects.toMatchObject({ status: 400 })
    await expect(readLimitedBody(eventOf('{"text":1}'), schema, 100)).rejects.toMatchObject({ status: 400, message: 'Validation failed' })
  })
})

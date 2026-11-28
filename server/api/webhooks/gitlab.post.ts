import { timingSafeEqual } from 'node:crypto'
import { createError, defineEventHandler, getRequestHeader, readBody } from 'nuxt/server'
import { gitlabWebhookSchema } from '#shared/schemas/gitlab'
import { handleWebhook } from '../../services/gitlab'

function sameSecret(received: string, expected: string) {
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export default defineEventHandler(async (event) => {
  const secret = useRuntimeConfig().gitlab.webhookSecret
  if (!secret || !sameSecret(getRequestHeader(event, 'x-gitlab-token') ?? '', secret)) {
    throw createError({ status: 401, message: 'Invalid webhook token' })
  }
  const parsed = gitlabWebhookSchema.safeParse(await readBody(event))
  if (!parsed.success) {
    return { ignored: true }
  }
  return { links: await handleWebhook(useDb(), useGitlabClient(), parsed.data) }
})

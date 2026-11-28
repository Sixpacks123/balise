import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineEventHandler } from 'nuxt/server'
import { getInstanceStatus } from '../../services/admin'

async function migrationsAvailable() {
  try {
    const journal = JSON.parse(await readFile(resolve('server/db/migrations/meta/_journal.json'), 'utf8')) as { entries: unknown[] }
    return journal.entries.length
  } catch {
    return null
  }
}

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { appUrl, smtp, gitlab } = useRuntimeConfig()
  return getInstanceStatus(useDb(), user.id, {
    appUrl,
    smtp: { configured: !!smtp.url, from: smtp.from },
    gitlab: { configured: !!(gitlab.url && gitlab.token), url: gitlab.url, webhookSecret: !!gitlab.webhookSecret },
    ssoProviders: ssoProviders().map(provider => provider.label),
    migrationsAvailable: await migrationsAvailable()
  })
})

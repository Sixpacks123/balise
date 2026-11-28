import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { auditQuerySchema } from '#shared/schemas/admin'
import { listAudit } from '../../services/audit'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const query = await getValidatedQuery(event, auditQuerySchema)
  return listAudit(useDb(), user.id, query)
})

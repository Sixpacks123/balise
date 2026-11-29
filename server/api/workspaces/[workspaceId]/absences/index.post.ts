import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createAbsenceSchema } from '#shared/schemas/workload'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createAbsence } from '../../../../services/workload'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createAbsenceSchema)
  return createAbsence(useDb(), user.id, workspaceId, input)
})

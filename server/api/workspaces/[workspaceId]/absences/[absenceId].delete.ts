import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { absenceParamsSchema } from '#shared/schemas/workload'
import { deleteAbsence } from '../../../../services/workload'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, absenceId } = readValidatedParams(event, absenceParamsSchema)
  await deleteAbsence(useDb(), user.id, workspaceId, absenceId)
  setResponseStatus(event, 204)
})

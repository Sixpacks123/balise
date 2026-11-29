import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createIntakeFormSchema } from '#shared/schemas/intake'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createIntakeForm } from '../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createIntakeFormSchema)
  return createIntakeForm(useDb(), user.id, workspaceId, input)
})

import { defineEventHandler } from 'nuxt/server'
import { intakeFormTokenParamsSchema } from '#shared/schemas/intake'
import { getPublicIntakeForm } from '../../services/intake'

/** Public: the token in the link is the access. */
export default defineEventHandler(async (event) => {
  const { token } = readValidatedParams(event, intakeFormTokenParamsSchema)
  return getPublicIntakeForm(useDb(), token)
})

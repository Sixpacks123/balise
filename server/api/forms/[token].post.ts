import { createError, defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { intakeFormTokenParamsSchema, publicIntakeSchema } from '#shared/schemas/intake'
import { submitPublicIntake } from '../../services/intake'

const MAX_BODY = 16 * 1024

/** Public: anyone with the link can send a request, within the limits of the IP. */
export default defineEventHandler(async (event) => {
  await limitByIp(event, 'intakeForm')
  if (Number(event.req.headers.get('content-length') ?? 0) > MAX_BODY) {
    throw createError({ status: 413, message: 'Request too large' })
  }
  const { token } = readValidatedParams(event, intakeFormTokenParamsSchema)
  const input = await readValidatedBody(event, publicIntakeSchema)
  const sent = await submitPublicIntake(useDb(), token, input)
  if (sent) {
    await mailRequester({ ...sent, title: input.title }, 'received')
  }
  setResponseStatus(event, 204)
})

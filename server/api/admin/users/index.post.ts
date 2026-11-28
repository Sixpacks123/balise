import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createUserSchema } from '#shared/schemas/admin'
import { createUserByAdmin, getInstanceName } from '../../../services/admin'
import { generateToken } from '../../../services/secrets'

export default defineEventHandler(async (event) => {
  const { user: actor } = await requireUserSession(event)
  const input = await readValidatedBody(event, createUserSchema)
  const { user, token } = await createUserByAdmin(useDb(), actor.id, { ...input, passwordHash: await hashPassword(generateToken()) })
  await audit(event, { actorId: actor.id, action: 'user.created', targetType: 'user', targetId: user.id, data: { email: user.email } })
  const url = appUrl(event, `/reset-password?token=${token}`)
  const instance = await getInstanceName(useDb())
  const emailSent = await sendMail({
    to: user.email,
    subject: `Your ${instance} account`,
    text: `${actor.name} created a ${instance} account for you. Open this link to choose your password. It expires in 7 days.\n\n${url}`
  }).catch(() => {
    console.error('[mail] account email failed')
    return false
  })
  return { user, url, emailSent }
})

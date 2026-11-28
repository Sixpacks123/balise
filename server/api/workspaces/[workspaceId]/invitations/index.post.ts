import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { addMemberSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getInstanceName } from '../../../../services/admin'
import { inviteMember } from '../../../../services/invitations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, addMemberSchema)
  const result = await inviteMember(useDb(), user.id, workspaceId, input)
  if (!result.invited) {
    return { invited: false as const, member: result.member }
  }
  const url = appUrl(event, `/invite/${result.token}`)
  const instance = await getInstanceName(useDb())
  const emailSent = await sendMail({
    to: result.invitation.email,
    subject: `${user.name} invited you to ${instance}`,
    text: `${user.name} invited you to join their workspace on ${instance} as ${result.invitation.role}. The link expires in 7 days.\n\n${url}`
  }).catch(() => {
    console.error('[mail] invitation email failed')
    return false
  })
  return { invited: true as const, invitation: result.invitation, url, emailSent }
})

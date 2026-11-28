import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1ReminderSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { remindTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const { at } = await readValidatedBody(event, v1ReminderSchema)
  const reminder = await remindTask(useDb(), auth, ref, at)
  setResponseStatus(event, 201)
  return reminder
})

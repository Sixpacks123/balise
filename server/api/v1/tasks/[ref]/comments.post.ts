import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CommentSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { addComment } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const { body } = await readValidatedBody(event, v1CommentSchema)
  const comment = await addComment(useDb(), auth, ref, body)
  setResponseStatus(event, 201)
  return comment
})

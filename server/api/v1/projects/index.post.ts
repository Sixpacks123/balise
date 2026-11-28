import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateProjectSchema } from '#shared/schemas/v1'
import { createProject } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const input = await readValidatedBody(event, v1CreateProjectSchema)
  const project = await createProject(useDb(), auth, input)
  setResponseStatus(event, 201)
  return project
})

import { createError, defineEventHandler, readBody } from 'nuxt/server'
import { handleMcpMessage } from '../v1/mcp'

export default defineEventHandler(async (event) => {
  if (event.req.method !== 'POST') {
    throw createError({ status: 405, message: 'This MCP server only accepts POST' })
  }
  const auth = await authenticateToken(event)
  const response = await handleMcpMessage(useDb(), auth, await readBody(event))
  if (!response) {
    return new Response(null, { status: 202 })
  }
  return response
})

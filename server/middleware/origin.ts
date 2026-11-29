import { createError, defineEventHandler, getRequestURL } from 'nuxt/server'

const safeMethods = ['GET', 'HEAD', 'OPTIONS']

export default defineEventHandler((event) => {
  const path = event.url.pathname
  if (safeMethods.includes(event.req.method) || path.startsWith('/api/v1/') || path === '/mcp') {
    return
  }
  const { appUrl, trustProxy } = useRuntimeConfig()
  const requestUrl = getRequestURL(event, { xForwardedHost: trustProxy, xForwardedProto: trustProxy })
  if (!isAllowedOrigin(event.req.headers, appOrigins(requestUrl, appUrl))) {
    throw createError({ status: 403, message: 'Cross-origin request rejected' })
  }
})

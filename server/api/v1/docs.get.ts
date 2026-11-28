import { defineEventHandler } from 'nuxt/server'
import { docsPage } from '../../v1/docs'

export default defineEventHandler((event) => {
  event.res.headers.set('content-type', 'text/html; charset=utf-8')
  return docsPage
})

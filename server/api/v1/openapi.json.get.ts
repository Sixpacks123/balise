import { defineEventHandler } from 'nuxt/server'
import { buildOpenApi } from '../../v1/openapi'

export default defineEventHandler(() => buildOpenApi())

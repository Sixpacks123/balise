import type { RequestEvent } from 'nuxt/server'
import { enforceRateLimit } from '../services/limits'

const MINUTE = 60 * 1000

export const limits = {
  login: { limit: 30, windowMs: 15 * MINUTE },
  register: { limit: 10, windowMs: 60 * MINUTE },
  passwordReset: { limit: 5, windowMs: 60 * MINUTE },
  calendar: { limit: 120, windowMs: 60 * MINUTE },
  intakeForm: { limit: 10, windowMs: 60 * MINUTE },
  share: { limit: 300, windowMs: 60 * MINUTE },
  sharePassword: { limit: 30, windowMs: 15 * MINUTE }
}

export async function limitByIp(event: RequestEvent, name: keyof typeof limits) {
  const { ip } = clientInfo(event)
  if (ip) {
    await enforceRateLimit(useDb(), `${name}:ip:${ip}`, limits[name].limit, limits[name].windowMs)
  }
}

export function passwordPolicy(email?: string) {
  return { minLength: useRuntimeConfig().passwordMinLength, email }
}

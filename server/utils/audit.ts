import type { RequestEvent } from 'nuxt/server'
import { recordAudit, type AuditInput } from '../services/audit'

export async function audit(event: RequestEvent, input: AuditInput) {
  await recordAudit(useDb(), input, clientInfo(event))
}

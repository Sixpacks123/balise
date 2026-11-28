import { purgeAudit } from '../../services/audit'
import { purgeRateLimits } from '../../services/limits'
import { purgeExpiredSessions } from '../../services/sessions'

export default defineTask({
  meta: {
    name: 'maintenance:purge',
    description: 'Delete expired sessions and audit entries older than the retention period'
  },
  async run() {
    const db = useDb()
    const sessions = await purgeExpiredSessions(db)
    const audit = await purgeAudit(db, useRuntimeConfig().auditRetentionDays)
    const rateLimits = await purgeRateLimits(db)
    return { result: { sessions, audit, rateLimits } }
  }
})

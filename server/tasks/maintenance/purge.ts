import { purgeAudit } from '../../services/audit'
import { purgeOrphanFiles } from '../../services/documents'
import { purgeRateLimits } from '../../services/limits'
import { purgeExpiredSessions } from '../../services/sessions'

const DAY = 24 * 60 * 60 * 1000

export default defineTask({
  meta: {
    name: 'maintenance:purge',
    description: 'Delete expired sessions, audit entries older than the retention period and files no document points to'
  },
  async run() {
    const db = useDb()
    const sessions = await purgeExpiredSessions(db)
    const audit = await purgeAudit(db, useRuntimeConfig().auditRetentionDays)
    const rateLimits = await purgeRateLimits(db)
    const files = await purgeOrphanFiles(db, useFiles().storage, new Date(Date.now() - DAY))
    return { result: { sessions, audit, rateLimits, files } }
  }
})

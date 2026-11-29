import { purgeAudit } from '../../services/audit'
import { purgeRateLimits } from '../../services/limits'
import { purgeExpiredSessions } from '../../services/sessions'
import { purgeTrash } from '../../services/trash'

export default defineTask({
  meta: {
    name: 'maintenance:purge',
    description: 'Delete expired sessions, and audit entries and trashed tasks older than their retention period'
  },
  async run() {
    const db = useDb()
    const config = useRuntimeConfig()
    const sessions = await purgeExpiredSessions(db)
    const audit = await purgeAudit(db, config.auditRetentionDays)
    const rateLimits = await purgeRateLimits(db)
    const trash = await purgeTrash(db, config.trashRetentionDays)
    return { result: { sessions, audit, rateLimits, trash } }
  }
})

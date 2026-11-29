import { sendReminders } from '../../services/notifications'
import { remindStatusReports } from '../../services/status-reports'

export default defineTask({
  meta: {
    name: 'reminders:send',
    description: 'Turn due reminders, tasks due soon and Friday status reports into notifications'
  },
  async run() {
    const db = useDb()
    return { result: { sent: await sendReminders(db) + await remindStatusReports(db) } }
  }
})

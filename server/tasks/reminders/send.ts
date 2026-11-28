import { sendReminders } from '../../services/notifications'

export default defineTask({
  meta: {
    name: 'reminders:send',
    description: 'Turn due reminders and tasks due soon into notifications'
  },
  async run() {
    return { result: { sent: await sendReminders(useDb()) } }
  }
})

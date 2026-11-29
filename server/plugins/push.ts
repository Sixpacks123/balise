import { pushChannel } from '../services/notifications'

// Pushes right after a notification is committed.
export default defineNitroPlugin(() => {
  listenAndRun(pushChannel, 'push:send')
})

import { pushChannel } from '../services/push'

// Pushes right after a notification is committed. The scheduled run catches anything missed.
export default defineNitroPlugin(() => {
  usePgClient().listen(pushChannel, () => {
    runTask('push:send').catch((error) => {
      console.error('[push] send failed', (error as { message?: string }).message)
    })
  }).catch((error) => {
    console.error('[push] cannot listen for notifications', (error as { message?: string }).message)
  })
})

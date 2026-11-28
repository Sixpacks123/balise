import { gitlabPushChannel } from '../services/gitlab-issues'

// Pushes right after a task change is committed. The scheduled run catches anything missed.
export default defineNitroPlugin(() => {
  let running = false
  let again = false

  async function push() {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        await runTask('gitlab:push')
      } while (again)
    } catch (error) {
      console.error('[gitlab] push failed', (error as { message?: string }).message)
    } finally {
      running = false
    }
  }

  usePgClient().listen(gitlabPushChannel, push).catch((error) => {
    console.error('[gitlab] cannot listen for pushes', (error as { message?: string }).message)
  })
})

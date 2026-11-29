/**
 * Runs a task each time the channel is notified, once at a time: a notification during a run starts another
 * run right after. The scheduled run of the task catches anything missed.
 */
export function listenAndRun(channel: string, task: string) {
  let running = false
  let again = false

  async function run() {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        await runTask(task)
      } while (again)
    } catch (error) {
      console.error(`[${task}] failed`, (error as { message?: string }).message)
    } finally {
      running = false
    }
  }

  usePgClient().listen(channel, run).catch((error) => {
    console.error(`[${task}] cannot listen to ${channel}`, (error as { message?: string }).message)
  })
}

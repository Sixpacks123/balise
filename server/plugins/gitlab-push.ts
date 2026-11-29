import { gitlabPushChannel } from '../services/gitlab-issues'

// Pushes right after a task change is committed.
export default defineNitroPlugin(() => {
  listenAndRun(gitlabPushChannel, 'gitlab:push')
})

import { createQueuedIssues, importPendingLinks, pushPending } from '../../services/gitlab-issues'

export default defineTask({
  meta: {
    name: 'gitlab:push',
    description: 'Write task changes to their GitLab issues, create the issues of new tasks and import the issues of newly synced projects'
  },
  async run() {
    const db = useDb()
    const client = useGitlabClient()
    const created = await createQueuedIssues(db, client)
    const pushed = await pushPending(db, client)
    const imported = await importPendingLinks(db, client)
    return { result: { created, ...pushed, imported } }
  }
})

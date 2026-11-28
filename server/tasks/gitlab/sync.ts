import { listAllLinks, syncLink } from '../../services/gitlab'

export default defineTask({
  meta: {
    name: 'gitlab:sync',
    description: 'Catch up on GitLab issues, merge requests, pipelines, tags and releases missed by webhooks'
  },
  async run() {
    const db = useDb()
    const client = useGitlabClient()
    let synced = 0
    const failed: string[] = []
    for (const link of await listAllLinks(db)) {
      try {
        synced += await syncLink(db, client, link)
      } catch (error) {
        failed.push(`${link.path}: ${(error as { message?: string }).message}`)
      }
    }
    return { result: { synced, failed } }
  }
})

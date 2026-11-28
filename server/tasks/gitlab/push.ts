import { pushPending } from '../../services/gitlab-issues'

export default defineTask({
  meta: {
    name: 'gitlab:push',
    description: 'Write task changes to their linked GitLab issues, retrying failed writes'
  },
  async run() {
    return { result: await pushPending(useDb(), useGitlabClient()) }
  }
})

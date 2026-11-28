import { createGitlabClient } from '../services/gitlab'

export function useGitlabClient() {
  const { url, token } = useRuntimeConfig().gitlab
  return createGitlabClient({ url, token })
}

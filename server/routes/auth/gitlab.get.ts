// Same origin as the synced GitLab: the signed-in account can stand for the user in issue assignees.
function syncedGitlab() {
  const { gitlab, oauth } = useRuntimeConfig()
  const origin = (url: string) => URL.canParse(url) ? new URL(url).origin : null
  return !!gitlab.url && origin(gitlab.url) === origin(oauth.gitlab.baseURL || 'https://gitlab.com')
}

export default defineOAuthGitLabEventHandler({
  config: { scope: ['read_user'] },
  async onSuccess(event, { user }) {
    return finishSsoLogin(event, {
      provider: 'gitlab',
      subject: String(user.id),
      email: user.email ?? null,
      emailVerified: Boolean(user.email && user.confirmed_at),
      name: user.name ?? user.username ?? null,
      ...(syncedGitlab() && { gitlab: { id: Number(user.id), username: String(user.username) } })
    })
  },
  onError(event, error) {
    return failSsoLogin(event, 'gitlab', error)
  }
})

export default defineOAuthGitLabEventHandler({
  config: { scope: ['read_user'] },
  async onSuccess(event, { user }) {
    return finishSsoLogin(event, {
      provider: 'gitlab',
      subject: String(user.id),
      email: user.email ?? null,
      emailVerified: Boolean(user.email && user.confirmed_at),
      name: user.name ?? user.username ?? null
    })
  },
  onError(event, error) {
    return failSsoLogin(event, 'gitlab', error)
  }
})

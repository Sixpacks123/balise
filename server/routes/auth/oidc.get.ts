export default defineOAuthOidcEventHandler({
  config: { scope: ['openid', 'profile', 'email'] },
  async onSuccess(event, { user }) {
    if (!user.sub) {
      return failSsoLogin(event, 'oidc', new Error('Your identity provider did not return a user'))
    }
    return finishSsoLogin(event, {
      provider: 'oidc',
      subject: user.sub,
      email: user.email ?? null,
      emailVerified: user.email_verified === true,
      name: user.name ?? user.preferred_username ?? null
    })
  },
  onError(event, error) {
    return failSsoLogin(event, 'oidc', error)
  }
})

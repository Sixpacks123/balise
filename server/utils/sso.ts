import { sendRedirect, type RequestEvent } from 'nuxt/server'
import type { IdentityProvider } from '#shared/schemas/admin'
import { generateToken } from '../services/secrets'
import { signInWithSso, type SsoProfile } from '../services/sso'
import { claimGitlabAccount, ensureInstanceAdmin } from '../services/users'

export function ssoProviders(): { id: IdentityProvider, label: string }[] {
  const { oauth, ssoOidcLabel } = useRuntimeConfig()
  return [
    ...(oauth.gitlab.clientId && oauth.gitlab.clientSecret ? [{ id: 'gitlab' as const, label: 'GitLab' }] : []),
    ...(oauth.oidc.clientId && oauth.oidc.openidConfig ? [{ id: 'oidc' as const, label: ssoOidcLabel }] : [])
  ]
}

export async function finishSsoLogin(event: RequestEvent, profile: SsoProfile) {
  const db = useDb()
  try {
    await limitByIp(event, 'login')
    const { user, outcome } = await signInWithSso(db, profile, { passwordHash: await hashPassword(generateToken()) })
    if (outcome === 'created') {
      await audit(event, { actorId: user.id, action: 'auth.register', data: { method: profile.provider } })
    }
    if (outcome !== 'signed_in') {
      await audit(event, { actorId: user.id, action: 'auth.sso_linked', data: { provider: profile.provider, email: profile.email } })
    }
    await ensureInstanceAdmin(db)
    if (profile.gitlab) {
      await claimGitlabAccount(db, user.id, profile.gitlab.id, profile.gitlab.username)
    }
    if (user.totpEnabledAt) {
      await requireSecondFactor(event, user.id)
      return sendRedirect(event, '/login?step=two-factor')
    }
    await completeLogin(event, user, profile.provider)
    return sendRedirect(event, '/')
  } catch (error) {
    return failSsoLogin(event, profile.provider, error, profile.email)
  }
}

export async function failSsoLogin(event: RequestEvent, provider: IdentityProvider, error: unknown, email: string | null = null) {
  const status = error instanceof Error && 'status' in error ? Number(error.status) : 500
  const message = status < 500 && error instanceof Error ? error.message : 'Single sign-on failed'
  await audit(event, { actorId: null, action: 'auth.login_failed', data: { provider, email, reason: message } })
  return sendRedirect(event, `/login?${new URLSearchParams({ error: message })}`)
}

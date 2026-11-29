import { and, eq, gt } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { invitations, userIdentities, users } from '../db/schema'
import type { IdentityProvider } from '#shared/schemas/admin'
import { assertEmailDomainAllowed, getRegistrationMode } from './admin'
import { joinFromInvitation } from './invitations'
import { createUser } from './users'

export type SsoProfile = {
  provider: IdentityProvider
  subject: string
  email: string | null
  emailVerified: boolean
  name: string | null
  /** The GitLab account, when the sign-in GitLab is also the synced one */
  gitlab?: { id: number, username: string }
}

export type SsoOutcome = 'signed_in' | 'linked' | 'created'

export async function signInWithSso(db: Db, profile: SsoProfile, options: { passwordHash: string }) {
  const known = await db
    .select({ user: users, identityId: userIdentities.id })
    .from(userIdentities)
    .innerJoin(users, eq(users.id, userIdentities.userId))
    .where(and(eq(userIdentities.provider, profile.provider), eq(userIdentities.subject, profile.subject)))
  if (known[0]) {
    await db.update(userIdentities).set({ lastUsedAt: new Date(), email: profile.email }).where(eq(userIdentities.id, known[0].identityId))
    return { user: assertEnabled(known[0].user), outcome: 'signed_in' as SsoOutcome }
  }

  if (!profile.email || !profile.emailVerified) {
    throw createError({ status: 403, message: 'Your identity provider did not share a verified email' })
  }
  const email = profile.email.toLowerCase()

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) })
  if (existing) {
    assertEnabled(existing)
    // Nobody proved they own this address when the account was created or renamed: it is not handed over.
    if (!existing.emailVerifiedAt) {
      throw createError({ status: 403, message: 'An account uses this email without having verified it: verify it, reset its password or ask an administrator' })
    }
    await linkIdentity(db, existing.id, profile, email)
    return { user: existing, outcome: 'linked' as SsoOutcome }
  }

  const pending = await db.query.invitations.findMany({ where: and(eq(invitations.email, email), gt(invitations.expiresAt, new Date())) })
  const mode = await getRegistrationMode(db)
  const hasUsers = (await db.select({ id: users.id }).from(users).limit(1)).length > 0
  if (hasUsers && (mode === 'closed' || (mode === 'invite' && !pending.length))) {
    throw createError({ status: 403, message: 'No Balise account matches this email' })
  }
  if (hasUsers && !pending.length) {
    await assertEmailDomainAllowed(db, email)
  }
  const user = await createUser(db, { email, name: profile.name?.trim() || email.split('@')[0]!, passwordHash: options.passwordHash, emailVerified: true })
  if (!user) {
    throw createError({ status: 409, message: 'Email already registered' })
  }
  await linkIdentity(db, user.id, profile, email)
  for (const invitation of pending) {
    await joinFromInvitation(db, user.id, invitation)
  }
  return { user, outcome: 'created' as SsoOutcome }
}

function assertEnabled<T extends { disabledAt: Date | null }>(user: T) {
  if (user.disabledAt) {
    throw createError({ status: 403, message: 'This account is disabled' })
  }
  return user
}

async function linkIdentity(db: Db, userId: string, profile: SsoProfile, email: string) {
  await db
    .insert(userIdentities)
    .values({ userId, provider: profile.provider, subject: profile.subject, email })
    .onConflictDoNothing()
}

import { and, eq, isNull, ne, notExists, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import type { GitlabClient } from './gitlab'
import { agents, emailVerifications, passwordResets, sessions, users } from '../db/schema'
import { assertEmailDomainAllowed, getPasswordLoginPolicy, getRegistrationMode } from './admin'
import { findInvitation, joinFromInvitation } from './invitations'

/** A person's account: agents have no password and never sign in. */
export async function findUserByEmail(db: Db, email: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), notExists(db.select({ id: agents.userId }).from(agents).where(eq(agents.userId, users.id)))))
  return user
}

export async function findActiveUser(db: Db, userId: string) {
  return db.query.users.findFirst({ where: and(eq(users.id, userId), isNull(users.disabledAt)) })
}

/** emailVerified: the caller knows the person receives mail there (invitation link, identity provider). */
export async function createUser(db: Db, { emailVerified, ...input }: { email: string, name: string, passwordHash: string, emailVerified?: boolean }) {
  const [user] = await db
    .insert(users)
    .values({ ...input, emailVerifiedAt: emailVerified ? new Date() : null, isAdmin: sql`not exists (select 1 from ${users})` })
    .onConflictDoNothing({ target: users.email })
    .returning()
  return user ?? null
}

export async function registerUser(db: Db, input: { email: string, name: string, passwordHash: string, invitationToken?: string }) {
  const invitation = input.invitationToken ? await findInvitation(db, input.invitationToken) : null
  if (invitation && invitation.email !== input.email) {
    throw createError({ status: 403, message: 'This invitation is for another email' })
  }
  const mode = await getRegistrationMode(db)
  const hasUsers = (await db.select({ id: users.id }).from(users).limit(1)).length > 0
  if (hasUsers && mode === 'closed') {
    throw createError({ status: 403, message: 'Registration is closed' })
  }
  if (hasUsers && mode === 'invite' && !invitation) {
    throw createError({ status: 403, message: 'Registration requires an invitation' })
  }
  if (hasUsers && !invitation) {
    await assertEmailDomainAllowed(db, input.email)
  }
  if (hasUsers && await getPasswordLoginPolicy(db) === 'admins') {
    throw createError({ status: 403, message: 'Sign up with single sign-on' })
  }
  const user = await createUser(db, { email: input.email, name: input.name, passwordHash: input.passwordHash, emailVerified: !!invitation })
  if (!user) {
    throw createError({ status: 409, message: 'Email already registered' })
  }
  if (invitation) {
    await joinFromInvitation(db, user.id, invitation)
  }
  return user
}

export async function ensureInstanceAdmin(db: Db) {
  await db.execute(sql`
    update ${users} set is_admin = true
    where id = (select id from ${users} where disabled_at is null order by created_at limit 1)
    and not exists (select 1 from ${users} where is_admin and disabled_at is null)`)
}

export function toProfile(user: typeof users.$inferSelect) {
  return { id: user.id, name: user.name, email: user.email, isAdmin: user.isAdmin, emailVerified: !!user.emailVerifiedAt, twoFactorEnabled: !!user.totpEnabledAt, gitlabUsername: user.gitlabUsername, gitlabLinked: user.gitlabUserId !== null }
}

export async function getProfile(db: Db, userId: string) {
  const user = await findActiveUser(db, userId)
  if (!user) {
    throw createError({ status: 401, message: 'Account not found or disabled' })
  }
  return toProfile(user)
}

export async function updateProfile(db: Db | Tx, userId: string, input: { name: string, email: string }) {
  const taken = await db.query.users.findFirst({ columns: { id: true }, where: and(eq(users.email, input.email), ne(users.id, userId)) })
  if (taken) {
    throw createError({ status: 409, message: 'Email already registered' })
  }
  const current = await db.query.users.findFirst({ columns: { email: true }, where: eq(users.id, userId) })
  const changed = current?.email !== input.email
  if (changed) {
    await assertEmailDomainAllowed(db, input.email)
  }
  const user = await db.transaction(async (tx) => {
    // A new address has to be verified again.
    const emailVerifiedAt = sql`case when ${users.email} = ${input.email} then ${users.emailVerifiedAt} end`
    const [row] = await tx.update(users).set({ ...input, emailVerifiedAt }).where(and(eq(users.id, userId), isNull(users.disabledAt))).returning()
    if (row && changed) {
      // A link mailed to the previous address proves nothing about the new one.
      await tx.delete(passwordResets).where(eq(passwordResets.userId, userId))
      await tx.delete(emailVerifications).where(eq(emailVerifications.userId, userId))
    }
    return row
  })
  if (!user) {
    throw createError({ status: 401, message: 'Account not found or disabled' })
  }
  return toProfile(user)
}

export async function recordLogin(db: Db, userId: string) {
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId))
}

export async function setPassword(db: Db, userId: string, passwordHash: string, options: { keepSessionId?: string } = {}) {
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, userId))
    await tx.delete(sessions).where(and(eq(sessions.userId, userId), options.keepSessionId ? ne(sessions.id, options.keepSessionId) : undefined))
  })
}

/** Links the GitLab user who matches a username, to sync assignees. A GitLab account belongs to one Balise user. */
export async function linkGitlabAccount(db: Db, client: GitlabClient, userId: string, username: string) {
  const account = await client.findUser(username)
  if (!account) {
    throw createError({ status: 404, message: 'GitLab user not found' })
  }
  const taken = await db.query.users.findFirst({ columns: { id: true }, where: and(eq(users.gitlabUserId, account.id), ne(users.id, userId)) })
  if (taken) {
    throw createError({ status: 409, message: 'This GitLab account is linked to another Balise user' })
  }
  await db.update(users).set({ gitlabUserId: account.id, gitlabUsername: account.username }).where(eq(users.id, userId))
  return getProfile(db, userId)
}

export async function unlinkGitlabAccount(db: Db, userId: string) {
  await db.update(users).set({ gitlabUserId: null, gitlabUsername: null }).where(eq(users.id, userId))
  return getProfile(db, userId)
}

/** Signing in with GitLab proves the account: it moves to this user, even from another one who typed its username. */
export async function claimGitlabAccount(db: Db, userId: string, gitlabUserId: number, username: string | null) {
  await db.transaction(async (tx) => {
    await tx.update(users).set({ gitlabUserId: null, gitlabUsername: null }).where(and(eq(users.gitlabUserId, gitlabUserId), ne(users.id, userId)))
    await tx.update(users).set({ gitlabUserId, gitlabUsername: username }).where(eq(users.id, userId))
  })
}

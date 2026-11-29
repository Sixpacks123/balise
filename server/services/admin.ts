import { and, asc, count, eq, ilike, isNotNull, isNull, max, ne, or, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { apiTokens, gitlabLinks, instanceSettings, members, sessions, userIdentities, users, workspaces } from '../db/schema'
import { clearRateLimit, isLocked, lockKey } from './limits'
import { createPasswordResetForUser } from './passwords'
import { listSessions, revokeSessions } from './sessions'
import { deleteAccount } from './account'

export type RegistrationMode = typeof instanceSettings.$inferSelect.registration

export async function requireInstanceAdmin(db: Db, userId: string) {
  const user = await db.query.users.findFirst({ columns: { isAdmin: true, disabledAt: true }, where: eq(users.id, userId) })
  if (!user?.isAdmin || user.disabledAt) {
    throw createError({ status: 403, message: 'Requires instance admin' })
  }
}

export async function getRegistrationMode(db: Db): Promise<RegistrationMode> {
  const settings = await db.query.instanceSettings.findFirst()
  return settings?.registration ?? 'open'
}

export type PasswordLoginPolicy = typeof instanceSettings.$inferSelect.passwordLogin

export async function getPasswordLoginPolicy(db: Db): Promise<PasswordLoginPolicy> {
  const settings = await db.query.instanceSettings.findFirst()
  return settings?.passwordLogin ?? 'all'
}

/** Password sign-in can be reserved to instance admins: everyone else then goes through single sign-on. */
export async function canSignInWithPassword(db: Db, user: { isAdmin: boolean }) {
  return user.isAdmin || await getPasswordLoginPolicy(db) !== 'admins'
}

const settingsColumns = {
  registration: instanceSettings.registration,
  twoFactor: instanceSettings.twoFactor,
  passwordLogin: instanceSettings.passwordLogin,
  announcement: instanceSettings.announcement,
  allowedEmailDomains: instanceSettings.allowedEmailDomains,
  name: instanceSettings.name,
  defaultInviteRole: instanceSettings.defaultInviteRole
}

export function isEmailDomainAllowed(domains: string[], email: string) {
  return !domains.length || domains.includes(email.split('@').pop()!.toLowerCase())
}

/** Self sign-up (password or SSO) without invitation and email changes are limited to the allowed domains, when there are any. */
export async function assertEmailDomainAllowed(db: Db | Tx, email: string) {
  const settings = await db.query.instanceSettings.findFirst({ columns: { allowedEmailDomains: true } })
  if (!isEmailDomainAllowed(settings?.allowedEmailDomains ?? [], email)) {
    throw createError({ status: 403, message: 'This email domain is not allowed' })
  }
}

export async function getInstanceName(db: Db) {
  const settings = await db.query.instanceSettings.findFirst({ columns: { name: true } })
  return settings?.name ?? 'Balise'
}

/** The name for everyone, the announcement and the default role of an invitation for signed-in users. */
export async function getPublicInstance(db: Db, signedIn: boolean) {
  const settings = await db.query.instanceSettings.findFirst({ columns: { name: true, announcement: true, defaultInviteRole: true } })
  const name = settings?.name ?? 'Balise'
  return signedIn
    ? { name, announcement: settings?.announcement ?? '', defaultInviteRole: settings?.defaultInviteRole ?? 'member' as const }
    : { name }
}

export async function getInstanceSettings(db: Db, actorId: string) {
  await requireInstanceAdmin(db, actorId)
  const [settings] = await db.select(settingsColumns).from(instanceSettings)
  return settings ?? { registration: 'open' as const, twoFactor: 'optional' as const, passwordLogin: 'all' as const, announcement: '', allowedEmailDomains: [], name: 'Balise', defaultInviteRole: 'member' as const }
}

export async function updateInstanceSettings(
  db: Db,
  actorId: string,
  input: Partial<Omit<typeof instanceSettings.$inferInsert, 'id'>>,
  options: { ssoEnabled: boolean }
) {
  await requireInstanceAdmin(db, actorId)
  if (input.passwordLogin === 'admins' && !options.ssoEnabled) {
    throw createError({ status: 400, message: 'Configure a single sign-on provider before restricting password sign-in' })
  }
  const [settings] = await db
    .insert(instanceSettings)
    .values({ id: 1, ...input })
    .onConflictDoUpdate({ target: instanceSettings.id, set: input })
    .returning(settingsColumns)
  return settings!
}

const userColumns = { id: users.id, name: users.name, email: users.email, isAdmin: users.isAdmin, disabledAt: users.disabledAt, lastLoginAt: users.lastLoginAt, totpEnabledAt: users.totpEnabledAt, createdAt: users.createdAt }

export type UserQuery = { q?: string, status?: 'active' | 'disabled' | 'admin', offset: number, limit: number }

export async function listUsers(db: Db, actorId: string, query: UserQuery) {
  await requireInstanceAdmin(db, actorId)
  const where = and(
    query.q ? or(ilike(users.name, `%${query.q}%`), ilike(users.email, `%${query.q}%`)) : undefined,
    query.status === 'active' ? isNull(users.disabledAt) : undefined,
    query.status === 'disabled' ? isNotNull(users.disabledAt) : undefined,
    query.status === 'admin' ? eq(users.isAdmin, true) : undefined
  )
  const [items, [total]] = await Promise.all([
    db.select(userColumns).from(users).where(where).orderBy(asc(users.name), asc(users.id)).offset(query.offset).limit(query.limit),
    db.select({ count: count() }).from(users).where(where)
  ])
  return { items, total: total!.count }
}

export async function getUserDetail(db: Db, actorId: string, userId: string, options: { loginMaxAttempts: number }) {
  await requireInstanceAdmin(db, actorId)
  const [user] = await db.select(userColumns).from(users).where(eq(users.id, userId))
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  const [userWorkspaces, tokens, userSessions, identities] = await Promise.all([
    db
      .select({ id: workspaces.id, name: workspaces.name, role: members.role })
      .from(members)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .where(eq(members.userId, userId))
      .orderBy(asc(workspaces.name)),
    db
      .select({ id: apiTokens.id, name: apiTokens.name, workspaceName: workspaces.name, scopes: apiTokens.scopes, lastUsedAt: apiTokens.lastUsedAt, expiresAt: apiTokens.expiresAt, createdAt: apiTokens.createdAt })
      .from(apiTokens)
      .innerJoin(workspaces, eq(workspaces.id, apiTokens.workspaceId))
      .where(eq(apiTokens.userId, userId))
      .orderBy(asc(apiTokens.name)),
    listSessions(db, userId),
    db
      .select({ id: userIdentities.id, provider: userIdentities.provider, email: userIdentities.email, createdAt: userIdentities.createdAt, lastUsedAt: userIdentities.lastUsedAt })
      .from(userIdentities)
      .where(eq(userIdentities.userId, userId))
      .orderBy(asc(userIdentities.provider))
  ])
  const locked = await isLocked(db, user.email, options.loginMaxAttempts)
  return { ...user, locked, workspaces: userWorkspaces, tokens, sessions: userSessions, identities }
}

export async function removeUserIdentity(db: Db, actorId: string, userId: string, identityId: string) {
  await requireInstanceAdmin(db, actorId)
  const [removed] = await db
    .delete(userIdentities)
    .where(and(eq(userIdentities.id, identityId), eq(userIdentities.userId, userId)))
    .returning({ provider: userIdentities.provider })
  if (!removed) {
    throw createError({ status: 404, message: 'Identity not found' })
  }
  return removed
}

export async function unlockUser(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  const user = await db.query.users.findFirst({ columns: { email: true }, where: eq(users.id, userId) })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  await clearRateLimit(db, lockKey(user.email))
}

const INVITE_VALIDITY_MS = 7 * 24 * 3600 * 1000

export async function createUserByAdmin(db: Db, actorId: string, input: { email: string, name: string, passwordHash: string }) {
  await requireInstanceAdmin(db, actorId)
  const [user] = await db.insert(users).values(input).onConflictDoNothing({ target: users.email }).returning(userColumns)
  if (!user) {
    throw createError({ status: 409, message: 'Email already registered' })
  }
  return { user, token: await createPasswordResetForUser(db, user.id, INVITE_VALIDITY_MS) }
}

export async function createResetLinkForUser(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  const user = await db.query.users.findFirst({ columns: { id: true, email: true, disabledAt: true }, where: eq(users.id, userId) })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  if (user.disabledAt) {
    throw createError({ status: 409, message: 'Enable the account first' })
  }
  return { email: user.email, token: await createPasswordResetForUser(db, user.id, INVITE_VALIDITY_MS) }
}

export async function deleteUser(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  if (userId === actorId) {
    throw createError({ status: 409, message: 'You cannot delete your own account here' })
  }
  await deleteAccount(db, userId)
}

export async function updateUser(db: Db, actorId: string, userId: string, input: { disabled?: boolean, isAdmin?: boolean }) {
  await requireInstanceAdmin(db, actorId)
  if (userId === actorId) {
    throw createError({ status: 409, message: 'You cannot change your own account here' })
  }
  const changes: Partial<typeof users.$inferInsert> = {}
  if (input.disabled !== undefined) {
    changes.disabledAt = input.disabled ? new Date() : null
  }
  if (input.isAdmin !== undefined) {
    changes.isAdmin = input.isAdmin
  }
  const user = await db.transaction(async (tx) => {
    const [row] = await tx.update(users).set(changes).where(and(eq(users.id, userId), ne(users.id, actorId))).returning(userColumns)
    if (row && input.disabled) {
      await tx.delete(sessions).where(eq(sessions.userId, userId))
    }
    return row
  })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  return user
}

export async function listUserSessions(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  return listSessions(db, userId)
}

export async function revokeUserSessions(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  return { revoked: await revokeSessions(db, userId) }
}

export type InstanceConfig = {
  appUrl: string
  smtp: { configured: boolean, from: string }
  gitlab: { configured: boolean, url: string, webhookSecret: boolean }
  ssoProviders: string[]
  migrationsAvailable: number | null
}

/** State of the configuration, without any secret: only whether each one is set. */
export async function getInstanceStatus(db: Db, actorId: string, config: InstanceConfig) {
  await requireInstanceAdmin(db, actorId)
  const [[links], migrations] = await Promise.all([
    db.select({ count: count(), lastSyncedAt: max(gitlabLinks.lastSyncedAt) }).from(gitlabLinks),
    db.execute<{ count: number }>(sql`select count(*)::int as count from drizzle.__drizzle_migrations`).catch(() => null)
  ])
  return {
    appUrl: config.appUrl || null,
    smtp: config.smtp,
    gitlab: { ...config.gitlab, linkedProjects: links!.count, lastSyncedAt: links!.lastSyncedAt },
    ssoProviders: config.ssoProviders,
    migrations: { applied: migrations?.[0]?.count ?? null, available: config.migrationsAvailable }
  }
}

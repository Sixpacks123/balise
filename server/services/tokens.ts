import { and, desc, eq, gt, isNull, or } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { apiTokens, members, users } from '../db/schema'
import { hasRole, requireRole, type Role } from './access'
import { generateToken, hashToken } from './secrets'

export type TokenScope = typeof apiTokens.$inferSelect.scopes[number]

export type ApiAuth = { userId: string, workspaceId: string, role: Role, scopes: TokenScope[] }

const PREFIX = 'bal_'

const DAY_MS = 24 * 3600 * 1000

const tokenColumns = { id: apiTokens.id, name: apiTokens.name, scopes: apiTokens.scopes, lastUsedAt: apiTokens.lastUsedAt, expiresAt: apiTokens.expiresAt, createdAt: apiTokens.createdAt }

export async function createApiToken(db: Db, actorId: string, workspaceId: string, input: { name: string, scopes: TokenScope[], expiresInDays?: number | null }) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const token = generateToken(PREFIX)
  const expiresAt = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * DAY_MS) : null
  const [row] = await db
    .insert(apiTokens)
    .values({ workspaceId, userId: actorId, name: input.name, scopes: input.scopes, tokenHash: hashToken(token), expiresAt })
    .returning(tokenColumns)
  return { ...row!, token }
}

export async function listApiTokens(db: Db, actorId: string, workspaceId: string, options: { all?: boolean } = {}) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  if (options.all && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Requires role admin' })
  }
  return db
    .select({ ...tokenColumns, userId: apiTokens.userId, userName: users.name })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(and(eq(apiTokens.workspaceId, workspaceId), options.all ? undefined : eq(apiTokens.userId, actorId)))
    .orderBy(desc(apiTokens.createdAt))
}

export async function revokeApiToken(db: Db, actorId: string, workspaceId: string, tokenId: string) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  const [row] = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.workspaceId, workspaceId), hasRole(role, 'admin') ? undefined : eq(apiTokens.userId, actorId)))
    .returning({ id: apiTokens.id })
  if (!row) {
    throw createError({ status: 404, message: 'Token not found' })
  }
}

export async function resolveApiToken(db: Db, token: string) {
  if (!token.startsWith(PREFIX)) {
    return null
  }
  const [row] = await db
    .select({ id: apiTokens.id, userId: apiTokens.userId, workspaceId: apiTokens.workspaceId, scopes: apiTokens.scopes, role: members.role })
    .from(apiTokens)
    .innerJoin(members, and(eq(members.workspaceId, apiTokens.workspaceId), eq(members.userId, apiTokens.userId)))
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(and(
      eq(apiTokens.tokenHash, hashToken(token)),
      isNull(users.disabledAt),
      or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))
    ))
  if (!row) {
    return null
  }
  await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id))
  return row
}

export function scopeForMethod(method: string): TokenScope {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) ? 'read' : 'write'
}

export async function revokeApiTokenAsInstanceAdmin(db: Db, tokenId: string) {
  const [row] = await db.delete(apiTokens).where(eq(apiTokens.id, tokenId)).returning({ id: apiTokens.id, workspaceId: apiTokens.workspaceId })
  if (!row) {
    throw createError({ status: 404, message: 'Token not found' })
  }
  return row
}

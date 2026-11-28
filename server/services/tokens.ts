import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { apiTokens, members } from '../db/schema'
import { requireRole, type Role } from './access'

export type TokenScope = typeof apiTokens.$inferSelect.scopes[number]

export type ApiAuth = { userId: string, workspaceId: string, role: Role, scopes: TokenScope[] }

const PREFIX = 'bal_'

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function createApiToken(db: Db, actorId: string, workspaceId: string, input: { name: string, scopes: TokenScope[] }) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const token = PREFIX + randomBytes(32).toString('base64url')
  const [row] = await db
    .insert(apiTokens)
    .values({ workspaceId, userId: actorId, name: input.name, scopes: input.scopes, tokenHash: hashToken(token) })
    .returning({ id: apiTokens.id, name: apiTokens.name, scopes: apiTokens.scopes, createdAt: apiTokens.createdAt })
  return { ...row!, lastUsedAt: null, token }
}

export async function listApiTokens(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db
    .select({ id: apiTokens.id, name: apiTokens.name, scopes: apiTokens.scopes, lastUsedAt: apiTokens.lastUsedAt, createdAt: apiTokens.createdAt })
    .from(apiTokens)
    .where(and(eq(apiTokens.workspaceId, workspaceId), eq(apiTokens.userId, actorId)))
    .orderBy(desc(apiTokens.createdAt))
}

export async function revokeApiToken(db: Db, actorId: string, workspaceId: string, tokenId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [row] = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.workspaceId, workspaceId), eq(apiTokens.userId, actorId)))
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
    .where(eq(apiTokens.tokenHash, hashToken(token)))
  if (!row) {
    return null
  }
  await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id))
  return row
}

export function scopeForMethod(method: string): TokenScope {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) ? 'read' : 'write'
}

import { and, desc, eq, gt, isNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import type { AgentAccess, ToolProfile } from '#shared/schemas/agents'
import { agents, apiTokens, members, users } from '../db/schema'
import { hasRole, requireRole, type Role } from './access'
import { generateToken, hashToken } from './secrets'

export type TokenScope = typeof apiTokens.$inferSelect.scopes[number]

/** agent is the access of an agent token, null for a person's token. toolProfile limits the MCP tools, all of them when absent. */
export type ApiAuth = { userId: string, workspaceId: string, role: Role, scopes: TokenScope[], agent: AgentAccess | null, toolProfile?: ToolProfile }

const PREFIX = 'bal_'

const DAY_MS = 24 * 3600 * 1000

const tokenColumns = { id: apiTokens.id, name: apiTokens.name, scopes: apiTokens.scopes, toolProfile: apiTokens.toolProfile, lastUsedAt: apiTokens.lastUsedAt, expiresAt: apiTokens.expiresAt, createdAt: apiTokens.createdAt }

/** Inserts a token for a user; the secret is only returned here. */
export async function issueApiToken(db: Db | Tx, values: { workspaceId: string, userId: string, name: string, scopes: TokenScope[], toolProfile?: ToolProfile, expiresAt?: Date | null }) {
  const token = generateToken(PREFIX)
  const [row] = await db
    .insert(apiTokens)
    .values({ ...values, tokenHash: hashToken(token) })
    .returning(tokenColumns)
  return { ...row!, token }
}

export async function createApiToken(db: Db, actorId: string, workspaceId: string, input: { name: string, scopes: TokenScope[], toolProfile?: ToolProfile, expiresInDays?: number | null }) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const expiresAt = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * DAY_MS) : null
  return issueApiToken(db, { workspaceId, userId: actorId, name: input.name, scopes: input.scopes, toolProfile: input.toolProfile, expiresAt })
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

/** An agent token works only while its owner is an active member of the workspace, with at least the agent's role. */
export async function resolveApiToken(db: Db, token: string) {
  if (!token.startsWith(PREFIX)) {
    return null
  }
  const ownerMember = alias(members, 'owner_member')
  const owner = alias(users, 'owner')
  const [row] = await db
    .select({ id: apiTokens.id, userId: apiTokens.userId, workspaceId: apiTokens.workspaceId, scopes: apiTokens.scopes, role: members.role, agent: agents.access, toolProfile: apiTokens.toolProfile, ownerRole: ownerMember.role, ownerId: owner.id })
    .from(apiTokens)
    .innerJoin(members, and(eq(members.workspaceId, apiTokens.workspaceId), eq(members.userId, apiTokens.userId)))
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .leftJoin(agents, eq(agents.userId, apiTokens.userId))
    .leftJoin(ownerMember, and(eq(ownerMember.workspaceId, apiTokens.workspaceId), eq(ownerMember.userId, agents.ownerId)))
    .leftJoin(owner, and(eq(owner.id, ownerMember.userId), isNull(owner.disabledAt)))
    .where(and(
      eq(apiTokens.tokenHash, hashToken(token)),
      isNull(users.disabledAt),
      or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))
    ))
  if (!row || (row.agent && !(row.ownerId && row.ownerRole && hasRole(row.ownerRole, row.role)))) {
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

import { createHash, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db'
import { apiTokens, members } from '../db/schema'

export type TokenScope = typeof apiTokens.$inferSelect.scopes[number]

const PREFIX = 'bal_'

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function createApiToken(db: Db, input: { workspaceId: string, userId: string, name: string, scopes: TokenScope[] }) {
  const token = PREFIX + randomBytes(32).toString('base64url')
  const [row] = await db.insert(apiTokens).values({ ...input, tokenHash: hashToken(token) }).returning({ id: apiTokens.id })
  return { id: row!.id, token }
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

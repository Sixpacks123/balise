import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, max, sum } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateFolderInput, UpdateDocumentInput, UpdateFolderInput, UploadDocumentInput } from '#shared/schemas/documents'
import { sanitizeFileName } from '#shared/schemas/documents'
import type { Db } from '../db'
import { documentFolders, documents, documentVersions, projects, tasks } from '../db/schema'
import { requireProjectRole, type Role } from './access'
import { logActivity } from './activity'
import type { FileStorage } from './storage'

/** The storage and its limits, in bytes. A quota of 0 is unlimited. */
export type Files = { storage: FileStorage, maxFileSize: number, workspaceQuota: number }

/** Types recognized from the extension. Anything else is served as application/octet-stream, and every file as an attachment. */
const contentTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation'
}

export function contentTypeOf(name: string) {
  const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return contentTypes[extension] ?? 'application/octet-stream'
}

export function storageKey(workspaceId: string, versionId: string) {
  return `${workspaceId}/${versionId}`
}

function notFound(name: string): never {
  throw createError({ status: 404, message: `${name} not found` })
}

async function requireOnDocument(db: Db, actorId: string, workspaceId: string, documentId: string, minimum: Role) {
  const [row] = await db.select({ projectId: documents.projectId, name: documents.name }).from(documents).where(and(eq(documents.workspaceId, workspaceId), eq(documents.id, documentId)))
  if (!row) {
    notFound('Document')
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row
}

async function requireOnFolder(db: Db, actorId: string, workspaceId: string, folderId: string, minimum: Role) {
  const [row] = await db.select({ projectId: documentFolders.projectId }).from(documentFolders).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.id, folderId)))
  if (!row) {
    notFound('Folder')
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row.projectId
}

async function assertFolder(db: Db, workspaceId: string, projectId: string, folderId: string | null | undefined) {
  if (!folderId) {
    return
  }
  const [row] = await db.select({ id: documentFolders.id }).from(documentFolders).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.projectId, projectId), eq(documentFolders.id, folderId)))
  if (!row) {
    throw createError({ status: 400, message: 'Unknown folder in this project' })
  }
}

async function assertTask(db: Db, workspaceId: string, projectId: string, taskId: string | undefined) {
  if (!taskId) {
    return
  }
  const [row] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), eq(tasks.id, taskId)))
  if (!row) {
    throw createError({ status: 400, message: 'Unknown task in this project' })
  }
}

/** Folders and documents of a project, each document with its versions, latest first. */
export async function listDocuments(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const [folders, rows, versions] = await Promise.all([
    db
      .select({ id: documentFolders.id, parentId: documentFolders.parentId, name: documentFolders.name, createdAt: documentFolders.createdAt })
      .from(documentFolders)
      .where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.projectId, projectId)))
      .orderBy(asc(documentFolders.name)),
    db
      .select({ id: documents.id, folderId: documents.folderId, taskId: documents.taskId, key: projects.key, taskNumber: tasks.number, name: documents.name, createdAt: documents.createdAt, updatedAt: documents.updatedAt })
      .from(documents)
      .innerJoin(projects, eq(projects.id, documents.projectId))
      .leftJoin(tasks, eq(tasks.id, documents.taskId))
      .where(and(eq(documents.workspaceId, workspaceId), eq(documents.projectId, projectId)))
      .orderBy(asc(documents.name)),
    db
      .select({ id: documentVersions.id, documentId: documentVersions.documentId, number: documentVersions.number, size: documentVersions.size, contentType: documentVersions.contentType, uploadedById: documentVersions.uploadedById, createdAt: documentVersions.createdAt })
      .from(documentVersions)
      .innerJoin(documents, eq(documents.id, documentVersions.documentId))
      .where(and(eq(documentVersions.workspaceId, workspaceId), eq(documents.projectId, projectId)))
      .orderBy(desc(documentVersions.number))
  ])
  return {
    folders,
    documents: rows.map(({ key, taskNumber, ...document }) => ({
      ...document,
      taskRef: taskNumber ? `${key}-${taskNumber}` : null,
      versions: versions.filter(version => version.documentId === document.id).map(({ documentId: _, ...version }) => version)
    }))
  }
}

/** Stores the file, then records it as a new document or, with documentId, as the next version of that document. */
export async function uploadDocument(db: Db, actorId: string, workspaceId: string, input: UploadDocumentInput, file: { name: string, data: Uint8Array }, files: Files) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  const name = sanitizeFileName(file.name)
  let existing: { id: string, name: string } | undefined
  if (input.documentId) {
    [existing] = await db.select({ id: documents.id, name: documents.name }).from(documents).where(and(eq(documents.workspaceId, workspaceId), eq(documents.projectId, input.projectId), eq(documents.id, input.documentId)))
    if (!existing) {
      notFound('Document')
    }
  } else {
    await assertFolder(db, workspaceId, input.projectId, input.folderId)
    await assertTask(db, workspaceId, input.projectId, input.taskId)
  }
  const size = file.data.byteLength
  if (size > files.maxFileSize) {
    throw createError({ status: 413, message: `File is larger than ${Math.floor(files.maxFileSize / 1024 / 1024)} MB` })
  }
  if (files.workspaceQuota) {
    const [used] = await db.select({ total: sum(documentVersions.size).mapWith(Number) }).from(documentVersions).where(eq(documentVersions.workspaceId, workspaceId))
    if ((used?.total ?? 0) + size > files.workspaceQuota) {
      throw createError({ status: 413, message: 'The storage quota of the workspace is reached' })
    }
  }

  const versionId = randomUUID()
  const key = storageKey(workspaceId, versionId)
  await files.storage.write(key, file.data)
  try {
    return await db.transaction(async (tx) => {
      const [document] = existing
        ? await tx.update(documents).set({ updatedAt: new Date() }).where(and(eq(documents.workspaceId, workspaceId), eq(documents.id, existing.id))).returning()
        : await tx.insert(documents).values({ workspaceId, projectId: input.projectId, folderId: input.folderId, taskId: input.taskId, name, createdById: actorId }).returning()
      const [last] = await tx.select({ number: max(documentVersions.number) }).from(documentVersions).where(eq(documentVersions.documentId, document!.id))
      const [version] = await tx
        .insert(documentVersions)
        .values({ id: versionId, workspaceId, documentId: document!.id, number: (last?.number ?? 0) + 1, size, contentType: contentTypeOf(name), uploadedById: actorId })
        .returning()
      await logActivity(tx, {
        workspaceId,
        actorId,
        entityType: 'document',
        entityId: document!.id,
        action: existing ? 'version_added' : 'created',
        data: { name: document!.name, projectId: input.projectId, number: version!.number }
      })
      return { ...document!, version: version! }
    })
  } catch (error) {
    await files.storage.remove(key)
    throw error
  }
}

export async function updateDocument(db: Db, actorId: string, workspaceId: string, documentId: string, input: UpdateDocumentInput) {
  const { projectId } = await requireOnDocument(db, actorId, workspaceId, documentId, 'member')
  await assertFolder(db, workspaceId, projectId, input.folderId)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(documents)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(documents.workspaceId, workspaceId), eq(documents.id, documentId)))
      .returning()
    await logActivity(tx, { workspaceId, actorId, entityType: 'document', entityId: documentId, action: 'updated', data: { name: row!.name, projectId, fields: Object.keys(input) } })
    return row!
  })
}

/** Deletes the document and the files of all its versions. A file left behind is removed by purgeOrphanFiles. */
export async function deleteDocument(db: Db, actorId: string, workspaceId: string, documentId: string, storage: FileStorage) {
  const { projectId, name } = await requireOnDocument(db, actorId, workspaceId, documentId, 'member')
  const versions = await db.transaction(async (tx) => {
    const deleted = await tx.delete(documentVersions).where(and(eq(documentVersions.workspaceId, workspaceId), eq(documentVersions.documentId, documentId))).returning({ id: documentVersions.id })
    await tx.delete(documents).where(and(eq(documents.workspaceId, workspaceId), eq(documents.id, documentId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'document', entityId: documentId, action: 'deleted', data: { name, projectId } })
    return deleted
  })
  await Promise.allSettled(versions.map(version => storage.remove(storageKey(workspaceId, version.id))))
}

/** The stored file of a version, the latest by default, with the name and type to serve it with. */
export async function getDocumentFile(db: Db, actorId: string, workspaceId: string, documentId: string, versionId?: string) {
  const { projectId, name } = await requireOnDocument(db, actorId, workspaceId, documentId, 'viewer')
  const [version] = await db
    .select({ id: documentVersions.id, size: documentVersions.size, contentType: documentVersions.contentType })
    .from(documentVersions)
    .where(and(eq(documentVersions.workspaceId, workspaceId), eq(documentVersions.documentId, documentId), versionId ? eq(documentVersions.id, versionId) : undefined))
    .orderBy(desc(documentVersions.number))
    .limit(1)
  if (!version) {
    notFound('Version')
  }
  return { projectId, name, size: version.size, contentType: version.contentType, key: storageKey(workspaceId, version.id) }
}

export async function createFolder(db: Db, actorId: string, workspaceId: string, input: CreateFolderInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertFolder(db, workspaceId, input.projectId, input.parentId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(documentFolders).values({ ...input, workspaceId, createdById: actorId }).returning()
    await logActivity(tx, { workspaceId, actorId, entityType: 'folder', entityId: row!.id, action: 'created', data: { name: row!.name, projectId: input.projectId } })
    return row!
  })
}

/** A folder cannot move into itself or one of its subfolders. */
async function assertNoCycle(db: Db, workspaceId: string, projectId: string, folderId: string, parentId: string) {
  const folders = await db.select({ id: documentFolders.id, parentId: documentFolders.parentId }).from(documentFolders).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.projectId, projectId)))
  const parentOf = new Map(folders.map(folder => [folder.id, folder.parentId]))
  for (let id: string | null | undefined = parentId; id; id = parentOf.get(id)) {
    if (id === folderId) {
      throw createError({ status: 400, message: 'A folder cannot move into itself' })
    }
  }
}

export async function updateFolder(db: Db, actorId: string, workspaceId: string, folderId: string, input: UpdateFolderInput) {
  const projectId = await requireOnFolder(db, actorId, workspaceId, folderId, 'member')
  if (input.parentId) {
    await assertFolder(db, workspaceId, projectId, input.parentId)
    await assertNoCycle(db, workspaceId, projectId, folderId, input.parentId)
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.update(documentFolders).set(input).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.id, folderId))).returning()
    await logActivity(tx, { workspaceId, actorId, entityType: 'folder', entityId: folderId, action: 'updated', data: { name: row!.name, projectId, fields: Object.keys(input) } })
    return row!
  })
}

/** Only an empty folder can be deleted, so that no file goes away unnoticed. */
export async function deleteFolder(db: Db, actorId: string, workspaceId: string, folderId: string) {
  const projectId = await requireOnFolder(db, actorId, workspaceId, folderId, 'member')
  const [[document], [child]] = await Promise.all([
    db.select({ id: documents.id }).from(documents).where(and(eq(documents.workspaceId, workspaceId), eq(documents.folderId, folderId))).limit(1),
    db.select({ id: documentFolders.id }).from(documentFolders).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.parentId, folderId))).limit(1)
  ])
  if (document || child) {
    throw createError({ status: 409, message: 'The folder is not empty' })
  }
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(documentFolders).where(and(eq(documentFolders.workspaceId, workspaceId), eq(documentFolders.id, folderId))).returning({ name: documentFolders.name })
    await logActivity(tx, { workspaceId, actorId, entityType: 'folder', entityId: folderId, action: 'deleted', data: { name: row!.name, projectId } })
  })
}

/**
 * Removes the stored files that no version points to any more: those of deleted tasks and workspaces, or a removal that failed.
 * Only files older than `before`, so that an upload in progress is left alone.
 */
export async function purgeOrphanFiles(db: Db, storage: FileStorage, before: Date) {
  const stale = (await storage.list()).filter(file => file.modifiedAt < before).map(file => file.key)
  let removed = 0
  for (let start = 0; start < stale.length; start += 500) {
    const keys = stale.slice(start, start + 500)
    const found = await db
      .select({ id: documentVersions.id, workspaceId: documentVersions.workspaceId })
      .from(documentVersions)
      .where(inArray(documentVersions.id, keys.map(key => key.split('/')[1]!)))
    const kept = new Set(found.map(version => storageKey(version.workspaceId, version.id)))
    const orphans = keys.filter(key => !kept.has(key))
    await Promise.all(orphans.map(key => storage.remove(key)))
    removed += orphans.length
  }
  return removed
}

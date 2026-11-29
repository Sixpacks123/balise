import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createFolderSchema, sanitizeFileName, updateDocumentSchema, updateFolderSchema, uploadDocumentSchema, type UploadDocumentInput } from '#shared/schemas/documents'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { workspaces } from '../db/schema'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import * as v1 from '../v1/operations'
import { listActivity } from './activity'
import { contentTypeOf, createFolder, deleteDocument, deleteFolder, getDocumentFile, listDocuments, purgeOrphanFiles, storageKey, updateDocument, updateFolder, uploadDocument, type Files } from './documents'
import { setGuestProjects } from './members'
import { createProject, updateProject } from './projects'
import { diskStorage } from './storage'
import { createTask, deleteTask } from './tasks'

const db = useTestDb()

const taskBase: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

function testFiles(limits: Partial<Files> = {}): Files {
  return { storage: diskStorage(mkdtempSync(join(tmpdir(), 'balise-files-'))), maxFileSize: 1000 * 1000, workspaceQuota: 0, ...limits }
}

function input(fields: Omit<UploadDocumentInput, 'name'>, name: string) {
  return uploadDocumentSchema.parse({ ...fields, name })
}

function body(text = 'hello') {
  return new Response(text).body!
}

async function readText(files: Files, key: string) {
  return new Response(await files.storage.read(key)).text()
}

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'DOC', name: 'Documents', description: '' })
  return { owner, workspace, project, files: testFiles() }
}

describe('file names', () => {
  it('keeps the last segment without control or reserved characters', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFileName('C:\\Users\\me\\spec v2.pdf')).toBe('spec v2.pdf')
    expect(sanitizeFileName('a<b>:c"d|e?f*\u0000g.txt')).toBe('a_b__c_d_e_f__g.txt')
    expect(sanitizeFileName('  ..  ')).toBe('file')
    expect(sanitizeFileName('x'.repeat(300))).toHaveLength(200)
    expect(sanitizeFileName('invoice\u202Efdp.exe')).toBe('invoice_fdp.exe')
  })

  it('refuses an empty change', () => {
    expect(updateDocumentSchema.safeParse({}).success).toBe(false)
    expect(updateFolderSchema.safeParse({}).success).toBe(false)
  })

  it('serves only known types, never HTML or SVG', () => {
    expect(contentTypeOf('photo.JPG')).toBe('image/jpeg')
    expect(contentTypeOf('spec.pdf')).toBe('application/pdf')
    expect(contentTypeOf('page.html')).toBe('application/octet-stream')
    expect(contentTypeOf('logo.svg')).toBe('application/octet-stream')
    expect(contentTypeOf('README')).toBe('application/octet-stream')
  })
})

describe('documents', () => {
  it('uploads a document, adds versions and serves each of them', async () => {
    const { owner, workspace, project, files } = await setup()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, '../Spec.pdf'), body('v1'), files)
    expect(document).toMatchObject({ name: 'Spec.pdf', version: { number: 1, size: 2, contentType: 'application/pdf' } })

    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'other name.pdf'), body('version 2'), files)
    const { documents } = await listDocuments(db, owner.id, workspace.id, project.id)
    expect(documents).toMatchObject([{ id: document.id, name: 'Spec.pdf', taskRef: null, versions: [{ number: 2, size: 9 }, { number: 1, size: 2 }] }])

    const latest = await getDocumentFile(db, owner.id, workspace.id, document.id)
    expect(latest).toMatchObject({ name: 'Spec.pdf', contentType: 'application/pdf', size: 9 })
    expect(await readText(files, latest.key)).toBe('version 2')
    const first = await getDocumentFile(db, owner.id, workspace.id, document.id, documents[0]!.versions[1]!.id)
    expect(await readText(files, first.key)).toBe('v1')
    expect(first.key).toBe(storageKey(workspace.id, document.version.id))
  })

  it('renames, moves and deletes a document with its files', async () => {
    const { owner, workspace, project, files } = await setup()
    const folder = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Specs' }))
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'draft.txt'), body(), files)
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'draft.txt'), body(), files)

    expect(await updateDocument(db, owner.id, workspace.id, document.id, updateDocumentSchema.parse({ name: 'final/spec.txt', folderId: folder.id }))).toMatchObject({ name: 'spec.txt', folderId: folder.id })
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).documents).toMatchObject([{ name: 'spec.txt', folderId: folder.id }])

    await deleteDocument(db, owner.id, workspace.id, document.id, files.storage)
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).documents).toEqual([])
    expect(await Array.fromAsync(files.storage.list())).toEqual([])
    await expect(getDocumentFile(db, owner.id, workspace.id, document.id)).rejects.toMatchObject({ status: 404 })
  })

  it('refuses a file too large, a full workspace and a folder or task of another project', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const foreignFolder = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: other.id, name: 'Elsewhere' }))
    const foreignTask = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: other.id, title: 'Elsewhere' })
    const small = testFiles({ maxFileSize: 4 })
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'big.txt'), body('too big'), small)).rejects.toMatchObject({ status: 413 })
    expect(await Array.fromAsync(small.storage.list())).toEqual([])

    const quota = testFiles({ workspaceQuota: 8 })
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'a.txt'), body('hello'), quota)
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'b.txt'), body('hello'), quota)).rejects.toMatchObject({ status: 413 })

    const files = testFiles()
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, folderId: foreignFolder.id }, 'a.txt'), body(), files)).rejects.toMatchObject({ status: 400 })
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, taskId: foreignTask.id }, 'a.txt'), body(), files)).rejects.toMatchObject({ status: 400 })
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: other.id }, 'a.txt'), body(), files)
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'a.txt'), body(), files)).rejects.toMatchObject({ status: 404 })
    await expect(updateDocument(db, owner.id, workspace.id, document.id, { folderId: (await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Here' }))).id })).rejects.toMatchObject({ status: 400 })
  })

  it('lets viewers and guests of the project read, and only members write', async () => {
    const { owner, workspace, project, files } = await setup()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'spec.txt'), body(), files)
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])

    for (const reader of [viewer, guest]) {
      expect((await listDocuments(db, reader.id, workspace.id, project.id)).documents).toHaveLength(1)
      expect(await getDocumentFile(db, reader.id, workspace.id, document.id)).toMatchObject({ name: 'spec.txt' })
      await expect(uploadDocument(db, reader.id, workspace.id, input({ projectId: project.id }, 'mine.txt'), body(), files)).rejects.toMatchObject({ status: 403 })
      await expect(updateDocument(db, reader.id, workspace.id, document.id, { name: 'renamed.txt' })).rejects.toMatchObject({ status: 403 })
      await expect(deleteDocument(db, reader.id, workspace.id, document.id, files.storage)).rejects.toMatchObject({ status: 403 })
      await expect(createFolder(db, reader.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Mine' }))).rejects.toMatchObject({ status: 403 })
    }
  })

  it('hides the documents of a private project and of another workspace', async () => {
    const { owner, workspace, project, files } = await setup()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'secret.txt'), body(), files)
    const member = await addTestMember(db, workspace.id, 'member')
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })

    await expect(listDocuments(db, member.id, workspace.id, project.id)).rejects.toMatchObject({ status: 404 })
    await expect(getDocumentFile(db, member.id, workspace.id, document.id)).rejects.toMatchObject({ status: 404 })
    expect((await listActivity(db, member.id, workspace.id, { limit: 50 })).filter(entry => entry.entityType === 'document')).toEqual([])
    expect((await listActivity(db, owner.id, workspace.id, { limit: 50 })).filter(entry => entry.entityType === 'document')).toMatchObject([{ action: 'created', data: { name: 'secret.txt' } }])

    const stranger = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, stranger.id)
    await expect(getDocumentFile(db, stranger.id, elsewhere.id, document.id)).rejects.toMatchObject({ status: 404 })
    await expect(deleteDocument(db, stranger.id, elsewhere.id, document.id, files.storage)).rejects.toMatchObject({ status: 404 })
  })
})

describe('folders', () => {
  it('nests, renames and moves folders, never into themselves', async () => {
    const { owner, workspace, project } = await setup()
    const specs = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Specs' }))
    const client = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Client', parentId: specs.id }))
    const archive = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Archive' }))

    await expect(updateFolder(db, owner.id, workspace.id, specs.id, { parentId: client.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateFolder(db, owner.id, workspace.id, specs.id, { parentId: specs.id })).rejects.toMatchObject({ status: 400 })
    await updateFolder(db, owner.id, workspace.id, client.id, { name: 'Customer', parentId: archive.id })
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).folders).toMatchObject([
      { name: 'Archive', parentId: null },
      { name: 'Customer', parentId: archive.id },
      { name: 'Specs', parentId: null }
    ])
  })

  it('deletes only an empty folder', async () => {
    const { owner, workspace, project, files } = await setup()
    const specs = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Specs' }))
    const child = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Child', parentId: specs.id }))
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, folderId: child.id }, 'a.txt'), body(), files)

    await expect(deleteFolder(db, owner.id, workspace.id, specs.id)).rejects.toMatchObject({ status: 409 })
    await expect(deleteFolder(db, owner.id, workspace.id, child.id)).rejects.toMatchObject({ status: 409 })
    await updateDocument(db, owner.id, workspace.id, document.id, { folderId: null })
    await deleteFolder(db, owner.id, workspace.id, child.id)
    await deleteFolder(db, owner.id, workspace.id, specs.id)
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).folders).toEqual([])
    await expect(deleteFolder(db, owner.id, workspace.id, specs.id)).rejects.toMatchObject({ status: 404 })
  })
})

describe('uploads', () => {
  it('stops a body sent in chunks as soon as it goes over the limit', async () => {
    const { owner, workspace, project } = await setup()
    const files = testFiles({ maxFileSize: 10 })
    let sent = 0
    const chunked = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++
        controller.enqueue(new Uint8Array(4))
      }
    })
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'big.bin'), chunked, files)).rejects.toMatchObject({ status: 413 })
    expect(sent).toBeLessThan(10)
    expect(await Array.fromAsync(files.storage.list())).toEqual([])
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).documents).toEqual([])
  })

  it('checks the rights before reading the body', async () => {
    const { workspace, project, files } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const stranger = await createTestUser(db)
    let read = false
    const watched = new ReadableStream<Uint8Array>({
      pull(controller) {
        read = true
        controller.close()
      }
    }, { highWaterMark: 0 })
    await expect(uploadDocument(db, viewer.id, workspace.id, input({ projectId: project.id }, 'a.txt'), watched, files)).rejects.toMatchObject({ status: 403 })
    await expect(uploadDocument(db, stranger.id, workspace.id, input({ projectId: project.id }, 'a.txt'), watched, files)).rejects.toMatchObject({ status: 404 })
    expect(read).toBe(false)
  })

  it('keeps the quota and the version numbers right under concurrent uploads', async () => {
    const { owner, workspace, project } = await setup()
    const quota = testFiles({ workspaceQuota: 8 })
    const results = await Promise.allSettled([1, 2, 3].map(n => uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, `${n}.txt`), body('hello'), quota)))
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected').map(result => (result as PromiseRejectedResult).reason.status)).toEqual([413, 413])
    expect(await Array.fromAsync(quota.storage.list())).toHaveLength(1)

    const files = testFiles()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'spec.pdf'), body(), files)
    await Promise.all([1, 2, 3].map(() => uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'spec.pdf'), body(), files)))
    const [listed] = (await listDocuments(db, owner.id, workspace.id, project.id)).documents.filter(item => item.id === document.id)
    expect(listed!.versions.map(version => version.number)).toEqual([4, 3, 2, 1])
  })

  it('refuses an upload to a full workspace before reading it', async () => {
    const { owner, workspace, project } = await setup()
    const files = testFiles({ workspaceQuota: 5 })
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'a.txt'), body('hello'), files)
    let read = false
    const watched = new ReadableStream<Uint8Array>({
      pull(controller) {
        read = true
        controller.close()
      }
    }, { highWaterMark: 0 })
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'b.txt'), watched, files)).rejects.toMatchObject({ status: 413 })
    expect(read).toBe(false)
  })

  it('gives a new version the type of the document name', async () => {
    const { owner, workspace, project, files } = await setup()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'spec.pdf'), body(), files)
    const version = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'page.html'), body('<script>'), files)
    expect(version).toMatchObject({ name: 'spec.pdf', version: { number: 2, contentType: 'application/pdf' } })
  })

  it('answers 404 for a version of a deleted document, and 409 for a deleted folder', async () => {
    const { owner, workspace, project, files } = await setup()
    const document = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'a.txt'), body(), files)
    await deleteDocument(db, owner.id, workspace.id, document.id, files.storage)
    await expect(uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: document.id }, 'a.txt'), body(), files)).rejects.toMatchObject({ status: 404 })

    const folder = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Gone' }))
    const other = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'b.txt'), body(), files)
    await deleteFolder(db, owner.id, workspace.id, folder.id)
    await expect(updateDocument(db, owner.id, workspace.id, other.id, { folderId: folder.id })).rejects.toMatchObject({ status: 400 })
  })

  it('goes away with its workspace, folders included', async () => {
    const { owner, workspace, project, files } = await setup()
    const parent = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Parent' }))
    const child = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Child', parentId: parent.id }))
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, folderId: child.id }, 'a.txt'), body(), files)
    await db.delete(workspaces).where(eq(workspaces.id, workspace.id))
    expect(await purgeOrphanFiles(db, files.storage, new Date(Date.now() + 60_000))).toBe(1)
  })
})

describe('task attachments', () => {
  it('are documents of the project, removed with their task and their files purged', async () => {
    const { owner, workspace, project, files } = await setup()
    const task = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: project.id, title: 'With a screenshot' })
    const attachment = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, taskId: task.id }, 'screen.png'), body(), files)
    const kept = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id }, 'kept.txt'), body(), files)
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).documents).toMatchObject([{ name: 'kept.txt', taskRef: null }, { name: 'screen.png', taskId: task.id, taskRef: task.ref }])

    await deleteTask(db, owner.id, workspace.id, task.id)
    expect((await listDocuments(db, owner.id, workspace.id, project.id)).documents).toMatchObject([{ id: kept.id }])

    expect(await purgeOrphanFiles(db, files.storage, new Date(Date.now() - 60_000))).toBe(0)
    expect(await purgeOrphanFiles(db, files.storage, new Date(Date.now() + 60_000))).toBe(1)
    expect((await Array.fromAsync(files.storage.list())).map(stored => stored.key)).toEqual([storageKey(workspace.id, kept.version.id)])
    expect(await files.storage.read(storageKey(workspace.id, attachment.version.id))).toBeNull()
  })
})

describe('api v1', () => {
  it('lists the documents of a project by folder path and task reference, and serves them', async () => {
    const { owner, workspace, project, files } = await setup()
    const auth: v1.ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read'], agent: null }
    const specs = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Specs' }))
    const client = await createFolder(db, owner.id, workspace.id, createFolderSchema.parse({ projectId: project.id, name: 'Client', parentId: specs.id }))
    const task = await createTask(db, owner.id, workspace.id, { ...taskBase, projectId: project.id, title: 'Mockups' })
    const brief = await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, folderId: client.id }, 'brief.pdf'), body(), files)
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, documentId: brief.id }, 'brief.pdf'), body('v2'), files)
    await uploadDocument(db, owner.id, workspace.id, input({ projectId: project.id, taskId: task.id }, 'screen.png'), body(), files)

    expect(await v1.listDocuments(db, auth, 'doc')).toMatchObject([
      { id: brief.id, name: 'brief.pdf', folder: 'Specs/Client', task: null, type: 'application/pdf', size: 2, version: 2, by: owner.email },
      { name: 'screen.png', folder: null, task: task.ref, type: 'image/png', version: 1 }
    ])
    expect(await v1.documentFile(db, auth, 'DOC', brief.id)).toMatchObject({ name: 'brief.pdf', size: 2 })

    await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    await expect(v1.documentFile(db, auth, 'OTH', brief.id)).rejects.toMatchObject({ status: 404 })
  })
})

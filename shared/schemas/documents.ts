import * as z from 'zod'

/** Last segment of a path, without control or reserved characters, at most 200 characters. */
export function sanitizeFileName(name: string) {
  const clean = (name.split(/[/\\]/).pop() ?? '')
    .replace(/[\p{Cc}<>:"|?*]/gu, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 200)
  return clean || 'file'
}

const fileName = z.string().trim().min(1).max(200).transform(sanitizeFileName)
const folderName = z.string().trim().min(1).max(100)

export const documentQuerySchema = z.object({
  projectId: z.uuid()
})

/** Form fields sent with the file. documentId adds a version to an existing document. */
export const uploadDocumentSchema = z.object({
  projectId: z.uuid(),
  folderId: z.uuid().optional(),
  taskId: z.uuid().optional(),
  documentId: z.uuid().optional()
})

export const updateDocumentSchema = z.object({
  name: fileName.optional(),
  folderId: z.uuid().nullable().optional()
})

export const createFolderSchema = z.object({
  projectId: z.uuid(),
  parentId: z.uuid().nullable().default(null),
  name: folderName
})

export const updateFolderSchema = z.object({
  name: folderName.optional(),
  parentId: z.uuid().nullable().optional()
})

export const documentParamsSchema = z.object({
  workspaceId: z.uuid(),
  documentId: z.uuid()
})

export const documentFileQuerySchema = z.object({
  version: z.uuid().optional()
})

export const folderParamsSchema = z.object({
  workspaceId: z.uuid(),
  folderId: z.uuid()
})

export type UploadDocumentInput = z.output<typeof uploadDocumentSchema>
export type UpdateDocumentInput = z.output<typeof updateDocumentSchema>
export type CreateFolderInput = z.output<typeof createFolderSchema>
export type UpdateFolderInput = z.output<typeof updateFolderSchema>

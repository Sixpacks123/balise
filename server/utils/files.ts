import { createError, type RequestEvent } from 'nuxt/server'
import type { Files } from '../services/documents'
import { diskStorage, type FileStorage } from '../services/storage'

const MB = 1024 * 1024

let storage: FileStorage | undefined

export function useFiles(): Files {
  const config = useRuntimeConfig().storage
  storage ??= diskStorage(config.dir)
  return { storage, maxFileSize: config.maxFileSizeMb * MB, workspaceQuota: config.workspaceQuotaMb * MB }
}

/** The single file of a multipart request, with its other fields. Refused before reading when the body is too large. */
export async function readUploadedFile(event: RequestEvent) {
  if (Number(event.req.headers.get('content-length') ?? 0) > useFiles().maxFileSize + MB) {
    throw createError({ status: 413, message: 'File too large' })
  }
  const form = await event.req.formData().catch(() => null)
  const file = form?.get('file')
  if (!form || !(file instanceof File)) {
    throw createError({ status: 400, message: 'Send the file as multipart/form-data, in the field file' })
  }
  const fields = Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === 'string'))
  return { fields, file: { name: file.name, data: new Uint8Array(await file.arrayBuffer()) } }
}

function contentDisposition(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encoded = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

/** Always an attachment with nosniff, so that an uploaded HTML or SVG file is never rendered by the browser. */
export async function fileResponse(file: { name: string, size: number, contentType: string, key: string }) {
  const body = await useFiles().storage.read(file.key)
  if (!body) {
    throw createError({ status: 404, message: 'File not found' })
  }
  return new Response(body, {
    headers: {
      'Content-Type': file.contentType,
      'Content-Length': String(file.size),
      'Content-Disposition': contentDisposition(file.name),
      'Content-Security-Policy': 'default-src \'none\'; sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache'
    }
  })
}

import { createError } from 'nuxt/server'
import type { Files } from '../services/documents'
import { diskStorage, type FileStorage } from '../services/storage'

/** Sizes are in decimal megabytes, as the interface shows them. */
const MB = 1000 * 1000

let storage: FileStorage | undefined

export function useFiles(): Files {
  const config = useRuntimeConfig().storage
  storage ??= diskStorage(config.dir)
  return { storage, maxFileSize: config.maxFileSizeMb * MB, workspaceQuota: config.workspaceQuotaMb * MB }
}

export function contentDisposition(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encoded = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

/** Always an attachment with nosniff and a sandbox, so that an uploaded HTML or SVG file is never rendered by the browser. */
export function fileHeaders(file: { name: string, size: number, contentType: string }) {
  return {
    'Content-Type': file.contentType,
    'Content-Length': String(file.size),
    'Content-Disposition': contentDisposition(file.name),
    'Content-Security-Policy': 'default-src \'none\'; sandbox',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-cache'
  }
}

export async function fileResponse(file: { name: string, size: number, contentType: string, key: string }) {
  const body = await useFiles().storage.read(file.key)
  if (!body) {
    throw createError({ status: 404, message: 'File not found' })
  }
  return new Response(body, { headers: fileHeaders(file) })
}

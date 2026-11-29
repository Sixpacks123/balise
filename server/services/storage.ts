import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, opendir, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createError } from 'nuxt/server'

/** Where the files are kept. Keys are generated ids, never derived from user input. */
export type FileStorage = {
  /** Writes the body as it arrives and resolves to its size; 413 as soon as it goes over maxBytes. */
  write: (key: string, body: ReadableStream<Uint8Array>, maxBytes: number) => Promise<number>
  /** Null when the file is missing. */
  read: (key: string) => Promise<ReadableStream<Uint8Array> | null>
  remove: (key: string) => Promise<void>
  /** Every stored file, writes in progress included as `<key>.part`. */
  list: () => AsyncIterable<{ key: string, modifiedAt: Date }>
}

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const keyPattern = new RegExp(`^${uuid}/${uuid}(\\.part)?$`)

export function diskStorage(dir: string): FileStorage {
  function path(key: string) {
    if (!keyPattern.test(key)) {
      throw new Error(`Invalid storage key ${key}`)
    }
    return join(dir, key)
  }

  return {
    async write(key, body, maxBytes) {
      const file = path(key)
      await mkdir(dirname(file), { recursive: true })
      let size = 0
      const limit = new Transform({
        transform(chunk: Buffer, _, done) {
          size += chunk.length
          done(size > maxBytes ? createError({ status: 413, message: 'File too large' }) : null, chunk)
        }
      })
      try {
        await pipeline(Readable.fromWeb(body as import('node:stream/web').ReadableStream), limit, createWriteStream(`${file}.part`))
        await rename(`${file}.part`, file)
      } catch (error) {
        await rm(`${file}.part`, { force: true })
        throw error
      }
      return size
    },
    async read(key) {
      const file = path(key)
      const found = await stat(file).catch(() => null)
      return found ? Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array> : null
    },
    async remove(key) {
      await rm(path(key), { force: true })
    },
    async* list() {
      const workspaces = await readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const workspace of workspaces.filter(entry => entry.isDirectory())) {
        for await (const entry of await opendir(join(dir, workspace.name))) {
          const key = `${workspace.name}/${entry.name}`
          if (entry.isFile() && keyPattern.test(key)) {
            yield { key, modifiedAt: (await stat(join(dir, key))).mtime }
          }
        }
      }
    }
  }
}

import { createReadStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { Readable } from 'node:stream'

/** Where the files are kept. Keys are generated ids, never derived from user input. */
export type FileStorage = {
  write: (key: string, data: Uint8Array) => Promise<void>
  /** Null when the file is missing. */
  read: (key: string) => Promise<ReadableStream<Uint8Array> | null>
  remove: (key: string) => Promise<void>
  list: () => Promise<{ key: string, modifiedAt: Date }[]>
}

const keyPattern = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/

export function diskStorage(dir: string): FileStorage {
  function path(key: string) {
    if (!keyPattern.test(key)) {
      throw new Error(`Invalid storage key ${key}`)
    }
    return join(dir, key)
  }

  return {
    async write(key, data) {
      const file = path(key)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(`${file}.part`, data)
      await rename(`${file}.part`, file)
    },
    async read(key) {
      const file = path(key)
      const found = await stat(file).catch(() => null)
      return found ? Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array> : null
    },
    async remove(key) {
      await rm(path(key), { force: true })
    },
    async list() {
      const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
      const keys = entries.filter(entry => entry.isFile()).map(entry => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      return Promise.all(keys.filter(key => keyPattern.test(key)).map(async key => ({ key, modifiedAt: (await stat(join(dir, key))).mtime })))
    }
  }
}

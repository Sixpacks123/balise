import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { purgeOrphanFiles } from './documents'
import { diskStorage } from './storage'

const db = useTestDb()

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'balise-storage-'))
  return { dir, storage: diskStorage(dir), key: `${randomUUID()}/${randomUUID()}` }
}

const body = (text: string) => new Response(text).body!

describe('disk storage', () => {
  it('writes, reads, lists and removes a file', async () => {
    const { storage, key } = setup()
    expect(await storage.write(key, body('hello'), 10)).toBe(5)
    expect(await new Response(await storage.read(key)).text()).toBe('hello')
    expect((await Array.fromAsync(storage.list())).map(file => file.key)).toEqual([key])
    await storage.remove(key)
    expect(await storage.read(key)).toBeNull()
  })

  it('refuses any key that is not two uuids', async () => {
    const { storage } = setup()
    const id = randomUUID()
    for (const key of ['../x', 'a/../../b', `${id}/../${id}`, `${id}/${id}/x`, `${id.toUpperCase()}/${id}`, id]) {
      await expect(storage.write(key, body('x'), 10)).rejects.toThrow('Invalid storage key')
      await expect(storage.read(key)).rejects.toThrow('Invalid storage key')
      await expect(storage.remove(key)).rejects.toThrow('Invalid storage key')
    }
  })

  it('leaves nothing behind when the body is too large', async () => {
    const { storage, key } = setup()
    await expect(storage.write(key, body('too large'), 4)).rejects.toMatchObject({ status: 413 })
    expect(await Array.fromAsync(storage.list())).toEqual([])
  })

  it('purges the writes interrupted long ago, and skips unknown files', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const { dir, storage } = setup()
    mkdirSync(join(dir, workspace.id))
    const part = join(dir, workspace.id, `${randomUUID()}.part`)
    writeFileSync(part, 'half')
    writeFileSync(join(dir, workspace.id, 'notes.txt'), 'not ours')
    writeFileSync(join(dir, 'README'), 'not ours')
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    utimesSync(part, old, old)

    expect(await purgeOrphanFiles(db, storage, new Date(Date.now() - 24 * 60 * 60 * 1000))).toBe(1)
    expect(await Array.fromAsync(storage.list())).toEqual([])
  })
})

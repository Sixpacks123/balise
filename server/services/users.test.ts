import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { useTestDb } from '../../test/db'
import { createUser, findUserByEmail } from './users'

const db = useTestDb()

describe('users', () => {
  it('creates a user and refuses a second one with the same email', async () => {
    const email = `${randomUUID()}@test.local`
    const user = await createUser(db, { email, name: 'Ada', passwordHash: 'hash' })

    expect(user).toMatchObject({ email, name: 'Ada' })
    expect(await createUser(db, { email, name: 'Other', passwordHash: 'hash' })).toBeNull()
    expect((await findUserByEmail(db, email))?.id).toBe(user!.id)
  })
})

import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { users } from '../db/schema'
import {
  base32Decode,
  base32Encode,
  confirmEnrollment,
  currentStep,
  decryptSecret,
  disableTwoFactor,
  encryptSecret,
  getTwoFactorStatus,
  isTwoFactorRequired,
  regenerateRecoveryCodes,
  resetTwoFactorByAdmin,
  startEnrollment,
  totpCode,
  verifySecondFactor
} from './two-factor'

const db = useTestDb()
const key = randomBytes(32).toString('hex')

async function enroll() {
  const user = await createTestUser(db)
  const { secret } = await startEnrollment(db, user.id, key)
  const { recoveryCodes } = await confirmEnrollment(db, user.id, key, totpCode(secret, currentStep()))
  return { user, secret, recoveryCodes }
}

describe('two-factor authentication', () => {
  it('matches the RFC 6238 test vector and round-trips base32 and encryption', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'))
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(base32Decode(secret).toString()).toBe('12345678901234567890')
    expect(totpCode(secret, Math.floor(59 / 30))).toBe('287082')
    expect(totpCode(secret, Math.floor(1111111109 / 30))).toBe('081804')
    expect(decryptSecret(key, encryptSecret(key, secret))).toBe(secret)
  })

  it('enables 2FA only with a valid code and refuses a code twice', async () => {
    const user = await createTestUser(db)
    const { secret } = await startEnrollment(db, user.id, key)
    await expect(confirmEnrollment(db, user.id, key, '000000')).rejects.toMatchObject({ status: 400 })

    const code = totpCode(secret, currentStep())
    const { recoveryCodes } = await confirmEnrollment(db, user.id, key, code)
    expect(recoveryCodes).toHaveLength(10)
    expect(await getTwoFactorStatus(db, user.id)).toEqual({ enabled: true, recoveryCodesLeft: 10 })

    expect(await verifySecondFactor(db, user.id, key, code)).toBe(false)
    expect(await verifySecondFactor(db, user.id, key, totpCode(secret, currentStep() + 1))).toBe(true)
  })

  it('accepts each recovery code once', async () => {
    const { user, recoveryCodes } = await enroll()

    expect(await verifySecondFactor(db, user.id, key, recoveryCodes[0]!.toUpperCase())).toBe(true)
    expect(await verifySecondFactor(db, user.id, key, recoveryCodes[0]!)).toBe(false)
    expect((await getTwoFactorStatus(db, user.id)).recoveryCodesLeft).toBe(9)

    const { recoveryCodes: fresh } = await regenerateRecoveryCodes(db, user.id, key, recoveryCodes[1]!)
    expect(await verifySecondFactor(db, user.id, key, recoveryCodes[2]!)).toBe(false)
    expect(await verifySecondFactor(db, user.id, key, fresh[0]!)).toBe(true)
  })

  it('disables with a code unless the policy requires it, and admins can reset it', async () => {
    const { user, recoveryCodes } = await enroll()
    await expect(disableTwoFactor(db, user.id, key, recoveryCodes[0]!, 'all')).rejects.toMatchObject({ status: 409 })
    await expect(disableTwoFactor(db, user.id, key, 'wrong-code', 'optional')).rejects.toMatchObject({ status: 400 })
    await disableTwoFactor(db, user.id, key, recoveryCodes[0]!, 'optional')
    expect((await getTwoFactorStatus(db, user.id)).enabled).toBe(false)

    const other = await enroll()
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
    await expect(resetTwoFactorByAdmin(db, other.user.id, admin.id)).rejects.toMatchObject({ status: 403 })
    await resetTwoFactorByAdmin(db, admin.id, other.user.id)
    expect(await getTwoFactorStatus(db, other.user.id)).toEqual({ enabled: false, recoveryCodesLeft: 0 })
  })

  it('applies the instance policy', () => {
    expect(isTwoFactorRequired('optional', true)).toBe(false)
    expect(isTwoFactorRequired('admins', true)).toBe(true)
    expect(isTwoFactorRequired('admins', false)).toBe(false)
    expect(isTwoFactorRequired('all', false)).toBe(true)
  })
})

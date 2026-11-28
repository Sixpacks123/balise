import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import type { instanceSettings } from '../db/schema'
import { recoveryCodes, users } from '../db/schema'
import { requireInstanceAdmin } from './admin'
import { generateToken, hashToken } from './secrets'

export type TwoFactorPolicy = typeof instanceSettings.$inferSelect.twoFactor

const STEP_SECONDS = 30
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const RECOVERY_CODE_COUNT = 10

export function base32Encode(buffer: Buffer) {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

export function base32Decode(input: string) {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of input.replace(/=+$/, '').toUpperCase()) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) {
      throw new Error('Invalid base32')
    }
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 15
  const binary = hmac.readUInt32BE(offset) & 0x7FFFFFFF
  return String(binary % 1_000_000).padStart(6, '0')
}

export function currentStep(now = Date.now()) {
  return Math.floor(now / 1000 / STEP_SECONDS)
}

function matchStep(secret: string, code: string, lastStep: number | null, now = Date.now()) {
  const step = currentStep(now)
  for (const candidate of [step - 1, step, step + 1]) {
    if (lastStep !== null && candidate <= lastStep) {
      continue
    }
    const expected = Buffer.from(totpCode(secret, candidate))
    const given = Buffer.from(code.padEnd(6).slice(0, 6))
    if (timingSafeEqual(expected, given)) {
      return candidate
    }
  }
  return null
}

export function encryptSecret(key: string, secret: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv)
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.')
}

export function decryptSecret(key: string, payload: string) {
  const [iv, tag, encrypted] = payload.split('.').map(part => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv!)
  decipher.setAuthTag(tag!)
  return Buffer.concat([decipher.update(encrypted!), decipher.final()]).toString('utf8')
}

function normalizeRecoveryCode(code: string) {
  return code.replace(/[\s-]/g, '').toLowerCase()
}

async function findUser(db: Db, userId: string) {
  const user = await db.query.users.findFirst({ where: and(eq(users.id, userId), isNull(users.disabledAt)) })
  if (!user) {
    throw createError({ status: 401, message: 'Account not found or disabled' })
  }
  return user
}

export async function startEnrollment(db: Db, userId: string, key: string) {
  const user = await findUser(db, userId)
  if (user.totpEnabledAt) {
    throw createError({ status: 409, message: 'Two-factor authentication is already enabled' })
  }
  const secret = base32Encode(randomBytes(20))
  await db.update(users).set({ totpSecret: encryptSecret(key, secret), totpLastStep: null }).where(eq(users.id, userId))
  const label = encodeURIComponent(`Balise:${user.email}`)
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Balise&algorithm=SHA1&digits=6&period=${STEP_SECONDS}` }
}

async function replaceRecoveryCodes(db: Db, userId: string) {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const raw = generateToken().replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase()
    return `${raw.slice(0, 5)}-${raw.slice(5)}`
  })
  await db.transaction(async (tx) => {
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId))
    await tx.insert(recoveryCodes).values(codes.map(code => ({ userId, codeHash: hashToken(normalizeRecoveryCode(code)) })))
  })
  return codes
}

async function checkTotp(db: Db, user: typeof users.$inferSelect, key: string, code: string) {
  if (!user.totpSecret) {
    return false
  }
  const step = matchStep(decryptSecret(key, user.totpSecret), code, user.totpLastStep)
  if (step === null) {
    return false
  }
  await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id))
  return true
}

export async function confirmEnrollment(db: Db, userId: string, key: string, code: string) {
  const user = await findUser(db, userId)
  if (user.totpEnabledAt || !user.totpSecret) {
    throw createError({ status: 409, message: 'Start the setup first' })
  }
  if (!(await checkTotp(db, user, key, code))) {
    throw createError({ status: 400, message: 'Invalid code' })
  }
  await db.update(users).set({ totpEnabledAt: new Date() }).where(eq(users.id, userId))
  return { recoveryCodes: await replaceRecoveryCodes(db, userId) }
}

export async function verifySecondFactor(db: Db, userId: string, key: string, code: string) {
  const user = await findUser(db, userId)
  if (!user.totpEnabledAt) {
    return true
  }
  if (/^\d{6}$/.test(code)) {
    return checkTotp(db, user, key, code)
  }
  const [used] = await db
    .update(recoveryCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(recoveryCodes.userId, userId), eq(recoveryCodes.codeHash, hashToken(normalizeRecoveryCode(code))), isNull(recoveryCodes.usedAt)))
    .returning({ id: recoveryCodes.id })
  return !!used
}

async function requireValidCode(db: Db, userId: string, key: string, code: string) {
  if (!(await verifySecondFactor(db, userId, key, code))) {
    throw createError({ status: 400, message: 'Invalid code' })
  }
}

export async function regenerateRecoveryCodes(db: Db, userId: string, key: string, code: string) {
  await requireValidCode(db, userId, key, code)
  return { recoveryCodes: await replaceRecoveryCodes(db, userId) }
}

async function clearTwoFactor(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    await tx.update(users).set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null }).where(eq(users.id, userId))
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId))
  })
}

export async function disableTwoFactor(db: Db, userId: string, key: string, code: string, policy: TwoFactorPolicy) {
  const user = await findUser(db, userId)
  if (isTwoFactorRequired(policy, user.isAdmin)) {
    throw createError({ status: 409, message: 'Two-factor authentication is required on this instance' })
  }
  await requireValidCode(db, userId, key, code)
  await clearTwoFactor(db, userId)
}

export async function resetTwoFactorByAdmin(db: Db, actorId: string, userId: string) {
  await requireInstanceAdmin(db, actorId)
  if (actorId === userId) {
    throw createError({ status: 409, message: 'You cannot reset your own two-factor authentication here' })
  }
  await clearTwoFactor(db, userId)
}

export async function getTwoFactorStatus(db: Db, userId: string) {
  const user = await findUser(db, userId)
  const codes = await db.select({ usedAt: recoveryCodes.usedAt }).from(recoveryCodes).where(eq(recoveryCodes.userId, userId))
  return { enabled: !!user.totpEnabledAt, recoveryCodesLeft: codes.filter(code => !code.usedAt).length }
}

export async function getTwoFactorPolicy(db: Db): Promise<TwoFactorPolicy> {
  const settings = await db.query.instanceSettings.findFirst()
  return settings?.twoFactor ?? 'optional'
}

export function isTwoFactorRequired(policy: TwoFactorPolicy, isAdmin: boolean) {
  return policy === 'all' || (policy === 'admins' && isAdmin)
}

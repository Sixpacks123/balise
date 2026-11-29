import type { InviteRole } from '../../../shared/schemas/admin'
import { boolean, index, integer, pgEnum, pgTable, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  /** Null until the person proved they receive mail at this address. */
  emailVerifiedAt: timestamp({ withTimezone: true }),
  isAdmin: boolean().notNull().default(false),
  disabledAt: timestamp({ withTimezone: true }),
  lastLoginAt: timestamp({ withTimezone: true }),
  totpSecret: text(),
  totpEnabledAt: timestamp({ withTimezone: true }),
  totpLastStep: integer(),
  gitlabUserId: integer().unique(),
  gitlabUsername: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
})

export const passwordResets = pgTable('password_resets', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  usedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  index().on(t.userId)
])

/** One pending link per user, void once the account's email is no longer the one it was sent to. */
export const emailVerifications = pgTable('email_verifications', {
  userId: uuid().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  email: text().notNull(),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull()
})

export const registrationMode = pgEnum('registration_mode', ['open', 'invite', 'closed'])

export const twoFactorPolicy = pgEnum('two_factor_policy', ['optional', 'admins', 'all'])

export const passwordLoginPolicy = pgEnum('password_login_policy', ['all', 'admins'])

export const instanceSettings = pgTable('instance_settings', {
  id: smallint().primaryKey().default(1),
  registration: registrationMode().notNull().default('open'),
  twoFactor: twoFactorPolicy().notNull().default('optional'),
  passwordLogin: passwordLoginPolicy().notNull().default('all'),
  announcement: text().notNull().default(''),
  allowedEmailDomains: text().array().notNull().default([]),
  name: text().notNull().default('Balise'),
  defaultInviteRole: text().$type<InviteRole>().notNull().default('member')
})

export const identityProvider = pgEnum('identity_provider', ['gitlab', 'oidc'])

export const userIdentities = pgTable('user_identities', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: identityProvider().notNull(),
  subject: text().notNull(),
  email: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow()
}, t => [
  unique().on(t.provider, t.subject),
  index().on(t.userId)
])

export const recoveryCodes = pgTable('recovery_codes', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text().notNull(),
  usedAt: timestamp({ withTimezone: true })
}, t => [
  index().on(t.userId)
])

export const sessions = pgTable('sessions', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  ip: text(),
  userAgent: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull()
}, t => [
  index().on(t.userId)
])

import { createError } from 'nuxt/server'

const common = new Set([
  '12345678', '123456789', '1234567890', '12345678910', '87654321', '11111111', '00000000', '11223344', '12341234', '12121212',
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'motdepasse', 'motdepasse1', 'azertyuiop',
  'azerty123', 'azerty12', 'qwertyuiop', 'qwerty123', 'qwerty12', 'qwerty1234', '1q2w3e4r', '1q2w3e4r5t', 'q1w2e3r4', 'zaq12wsx',
  'iloveyou', 'iloveyou1', 'jetaime1', 'sunshine', 'princess', 'football', 'baseball', 'superman', 'batman123', 'starwars',
  'whatever', 'trustno1', 'letmein1', 'welcome1', 'welcome123', 'bienvenue', 'admin123', 'administrator', 'changeme', 'default1',
  'abcd1234', 'abc12345', 'abcdefgh', 'aaaaaaaa', 'asdfghjk', 'asdfasdf', 'computer', 'internet', 'michelle', 'jennifer',
  'samsung1', 'pokemon1', 'dragon123', 'master123', 'monkey123', 'shadow123', 'soleil123', 'chocolat', 'doudou123', 'marseille',
  'balise123', 'balise1234'
])

export function assertPasswordPolicy(password: string, options: { minLength: number, email?: string }) {
  if (password.length < options.minLength) {
    throw createError({ status: 400, message: `Password must be at least ${options.minLength} characters` })
  }
  const normalized = password.toLowerCase()
  if (common.has(normalized) || (options.email && normalized === options.email.toLowerCase())) {
    throw createError({ status: 400, message: 'This password is too common, choose another one' })
  }
}

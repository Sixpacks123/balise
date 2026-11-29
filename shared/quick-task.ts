import * as z from 'zod'
import { taskPriorities, type TaskPriority } from './schemas/tasks'

/**
 * Quick task syntax: `Fix the login tomorrow @paul #bug !p1 ^beta`.
 * The parser is pure: it reads names, the caller resolves them against its workspace.
 */

export const quickLocales = ['en', 'fr'] as const
export type QuickLocale = typeof quickLocales[number]

/** A token and where it is in the line; value is a name, a priority or a YYYY-MM-DD date. */
export type QuickToken = { start: number, end: number, text: string } & (
  { kind: 'assignee' | 'label' | 'milestone' | 'due', value: string } | { kind: 'priority', value: TaskPriority }
)

export type QuickTask = {
  title: string
  assignee: string | null
  labels: string[]
  priority: TaskPriority | null
  due: string | null
  milestone: string | null
  tokens: QuickToken[]
}

/** The parser's result, checked again on the server before anything is resolved. */
export const quickTaskSchema = z.object({
  title: z.string().trim().min(1, 'The quick text leaves no title').max(300),
  assignee: z.string().min(1).nullable(),
  labels: z.array(z.string().min(1)).max(20),
  priority: z.enum(taskPriorities).nullable(),
  due: z.iso.date().nullable(),
  milestone: z.string().min(1).nullable()
})

/** Lower case, without accents, typographic apostrophes made straight. */
function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’`]/g, '\'')
}

/** How a name is written after @, # or ^: `Paul Martin` is `paul-martin`. */
export function quickHandle(name: string) {
  return normalize(name.trim()).replace(/\s+/g, '-')
}

const priorityWords = new Map<string, TaskPriority>([
  ['p1', 'urgent'], ['urgent', 'urgent'], ['urgente', 'urgent'],
  ['p2', 'high'], ['high', 'high'], ['haute', 'high'], ['elevee', 'high'],
  ['p3', 'medium'], ['medium', 'medium'], ['moyenne', 'medium'], ['normal', 'medium'], ['normale', 'medium'],
  ['p4', 'low'], ['low', 'low'], ['basse', 'low'], ['faible', 'low']
])

const dayOffsets = new Map([['today', 0], ['aujourd\'hui', 0], ['tomorrow', 1], ['demain', 1], ['apres-demain', 2]])

/** Index in ISO order, Monday first. */
const weekdays = new Map([
  ...['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day, index) => [day, index] as const),
  ...['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'].map((day, index) => [day, index] as const)
])

const units = new Map<string, 'day' | 'week' | 'month'>([
  ['day', 'day'], ['days', 'day'], ['jour', 'day'], ['jours', 'day'],
  ['week', 'week'], ['weeks', 'week'], ['semaine', 'week'], ['semaines', 'week'],
  ['month', 'month'], ['months', 'month'], ['mois', 'month']
])

const ones = new Set(['a', 'an', 'one', 'un', 'une'])

/** A date after these words belongs to the title: `the meeting of monday`, `la réunion de lundi`. */
const datePrepositions = new Set(['of', 'from', 'since', 'de', 'du', 'des', 'depuis'])

const trailingPunctuation = /[.,;:!?)]+$/

type Word = { text: string, start: number, end: number }

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function addDays(today: string, days: number) {
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return isoDate(date)
}

function addMonths(today: string, months: number) {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return isoDate(new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))))
}

function isoWeekday(today: string) {
  return (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
}

function validDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? isoDate(date) : null
}

/** `15/12` in French, `12/15` in English; without a year, the next such day. */
function numericDate(text: string, today: string, locale: QuickLocale) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (iso) {
    return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  }
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(text)
  if (!match) {
    return null
  }
  const [first, second] = [Number(match[1]), Number(match[2])]
  const [day, month] = locale === 'fr' ? [first, second] : [second, first]
  if (match[3]) {
    return validDate(match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]), month, day)
  }
  const year = Number(today.slice(0, 4))
  const date = validDate(year, month, day)
  return date && date < today ? validDate(year + 1, month, day) : date
}

/** The date that starts at words[index], with the number of words it takes. */
function matchDate(words: string[], index: number, today: string, locale: QuickLocale): { date: string, length: number } | null {
  const [word = '', next = '', third = ''] = words.slice(index, index + 3)
  const offset = dayOffsets.get(word)
  if (offset !== undefined) {
    return { date: addDays(today, offset), length: 1 }
  }
  const nextWeekStart = 7 - isoWeekday(today)
  const nextWeekday = weekdays.get(next)
  if (word === 'next' && nextWeekday !== undefined) {
    return { date: addDays(today, nextWeekStart + nextWeekday), length: 2 }
  }
  const weekday = weekdays.get(word)
  if (weekday !== undefined) {
    if (next === 'prochain' || next === 'prochaine') {
      return { date: addDays(today, nextWeekStart + weekday), length: 2 }
    }
    return { date: addDays(today, (weekday - isoWeekday(today) + 7) % 7 || 7), length: 1 }
  }
  const unit = units.get(third)
  if ((word === 'in' || word === 'dans') && unit) {
    const count = ones.has(next) ? 1 : /^\d{1,3}$/.test(next) ? Number(next) : null
    if (count === null) {
      return null
    }
    return { date: unit === 'month' ? addMonths(today, count) : addDays(today, unit === 'week' ? count * 7 : count), length: 3 }
  }
  const date = numericDate(word, today, locale)
  return date ? { date, length: 1 } : null
}

function reference(word: Word): QuickToken | null {
  const text = word.text.replace(trailingPunctuation, '')
  const name = text.slice(1)
  const span = { start: word.start, end: word.end, text }
  switch (text[0]) {
    case '@':
      return name ? { ...span, kind: 'assignee', value: name } : null
    case '^':
      return name ? { ...span, kind: 'milestone', value: name } : null
    case '#':
      return name && !/^\d+$/.test(name) ? { ...span, kind: 'label', value: name } : null
    case '!': {
      const priority = priorityWords.get(normalize(name))
      return priority ? { ...span, kind: 'priority', value: priority } : null
    }
    default:
      return null
  }
}

/**
 * Reads the assignee, labels, priority, due date and milestone out of a line; the rest is the title.
 * today is the date in the user's time zone (YYYY-MM-DD). Words in English and French are both understood;
 * locale only sets the order of a numeric date. A second assignee, priority, date or milestone stays in the title.
 */
export function parseQuickTask(text: string, today: string, locale: QuickLocale = 'en'): QuickTask {
  const words: Word[] = [...text.matchAll(/\S+/g)].map(match => ({ text: match[0], start: match.index, end: match.index + match[0].length }))
  const normalized = words.map(word => normalize(word.text.replace(trailingPunctuation, '')))
  const tokens: QuickToken[] = []
  const has = (kind: QuickToken['kind']) => tokens.some(token => token.kind === kind)

  for (let index = 0; index < words.length; index++) {
    const token = reference(words[index]!)
    if (token) {
      if (token.kind === 'label' || !has(token.kind)) {
        tokens.push(token)
      }
      continue
    }
    const date = has('due') || datePrepositions.has(normalized[index - 1] ?? '') ? null : matchDate(normalized, index, today, locale)
    if (date) {
      const start = words[index]!.start
      const end = words[index + date.length - 1]!.end
      tokens.push({ kind: 'due', start, end, text: text.slice(start, end).replace(trailingPunctuation, ''), value: date.date })
      index += date.length - 1
    }
  }

  let title = ''
  let from = 0
  for (const token of tokens) {
    title += text.slice(from, token.start)
    from = token.end
  }
  title += text.slice(from)

  const labels = tokens.filter(token => token.kind === 'label').map(token => token.value)
  const first = (kind: 'assignee' | 'due' | 'milestone') => tokens.find(token => token.kind === kind)?.value ?? null
  return {
    title: title.replace(/\s+/g, ' ').trim(),
    assignee: first('assignee'),
    labels: labels.filter((label, index) => labels.findIndex(other => quickHandle(other) === quickHandle(label)) === index),
    priority: tokens.find((token): token is Extract<QuickToken, { kind: 'priority' }> => token.kind === 'priority')?.value ?? null,
    due: first('due'),
    milestone: first('milestone'),
    tokens
  }
}

export type QuickDirectory = {
  selfId: string
  members: { userId: string, email: string, name: string }[]
  labels: { id: string, name: string }[]
  milestones: { id: string, name: string }[]
}

/** The handle that names this member without doubt: the name, or the email when another member has the same name. */
export function memberHandle(member: QuickDirectory['members'][number], members: QuickDirectory['members']) {
  const handle = quickHandle(member.name)
  return members.some(other => other.userId !== member.userId && quickHandle(other.name) === handle) ? member.email : handle
}

function findMember(directory: QuickDirectory, name: string) {
  const handle = quickHandle(name)
  if (handle === 'me' || handle === 'moi') {
    return directory.selfId
  }
  const matches = directory.members.filter(member => [member.email, member.email.split('@')[0]!, member.name].some(candidate => quickHandle(candidate) === handle))
  return matches.length === 1 ? matches[0]!.userId : null
}

function findByName(items: { id: string, name: string }[], name: string) {
  const matches = items.filter(item => quickHandle(item.name) === quickHandle(name))
  return matches.length === 1 ? matches[0]!.id : null
}

/** Ids for the names of a parsed task; unresolved lists the references that match no one, or several. */
export function resolveQuickTask(task: Pick<QuickTask, 'assignee' | 'labels' | 'milestone'>, directory: QuickDirectory) {
  const unresolved: string[] = []
  const resolve = (prefix: string, name: string | null, find: (name: string) => string | null) => {
    if (name === null) {
      return null
    }
    const id = find(name)
    if (!id) {
      unresolved.push(prefix + name)
    }
    return id
  }
  const assigneeId = resolve('@', task.assignee, name => findMember(directory, name))
  const labelIds = task.labels.flatMap(name => resolve('#', name, label => findByName(directory.labels, label)) ?? [])
  const milestoneId = resolve('^', task.milestone, name => findByName(directory.milestones, name))
  return { assigneeId, labelIds, milestoneId, unresolved }
}

/** Today in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

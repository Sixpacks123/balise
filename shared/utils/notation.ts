/** Dates and member mentions written in free text: the quick add of a task, the actions of meeting notes. */

function isoDay(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null
}

/**
 * `2026-12-15`, or `15/12` and `15/12/2027` day first (month first with `month-first`, as in `12/15`).
 * Without a year, the next such day on or after `today`. Null for anything else or a day that does not exist.
 */
export function parseDay(value: string, today: string, order: 'day-first' | 'month-first' = 'day-first') {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (iso) {
    return isoDay(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  }
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(value)
  if (!match) {
    return null
  }
  const [first, second] = [Number(match[1]), Number(match[2])]
  const [day, month] = order === 'day-first' ? [first, second] : [second, first]
  if (match[3]) {
    const year = Number(match[3])
    return isoDay(year < 100 ? 2000 + year : year, month, day)
  }
  const thisYear = Number(today.slice(0, 4))
  const date = isoDay(thisYear, month, day)
  return date && date < today ? isoDay(thisYear + 1, month, day) : date
}

function simplify(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

const mentionKeys = [
  (person: { email: string }) => person.email,
  (person: { email: string }) => person.email.split('@')[0]!,
  (person: { name: string }) => person.name,
  (person: { name: string }) => person.name.trim().split(/\s+/)[0]!
]

/**
 * The member named by a mention, without its @: by email, the part of the email before the @, full name
 * (`paul-martin` or `Paul Martin`), then first name. The first key that matches decides; null when it matches several.
 */
export function resolveMention<T extends { userId: string, name: string, email: string }>(mention: string, people: T[]) {
  const wanted = simplify(mention)
  for (const key of mentionKeys) {
    const matches = people.filter(person => simplify(key(person)) === wanted)
    if (matches.length) {
      return matches.length === 1 ? matches[0]! : null
    }
  }
  return null
}

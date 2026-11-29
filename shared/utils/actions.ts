/** An action line of meeting notes: `Action: prepare the demo @paul 05/12`. */
export type ParsedAction = {
  /** The text after `Action:`, which identifies the action in its notes. */
  text: string
  title: string
  mention: string | null
  /** YYYY-MM-DD */
  due: string | null
}

const actionLine = /^(?:[-*+]\s+|\d+[.)]\s+|\[[ x]\]\s+)*(?:\*\*|__)?action(?:\*\*|__)?\s*:(?:\*\*|__)?\s*(.+)$/i
const mentionPattern = /(?:^|\s)@([\p{L}\p{N}._-]+)/u
const datePattern = /(?:^|\s)(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?)(?=\s|$|[.,;])/

function isoDay(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null
}

/** Day-first dates; without a year, the next such day on or after `today`. */
export function parseDay(value: string, today: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    return isoDay(year!, month!, day!)
  }
  const [day, month, year] = value.split('/').map(Number)
  if (year !== undefined) {
    return isoDay(year < 100 ? 2000 + year : year, month!, day!)
  }
  const thisYear = Number(today.slice(0, 4))
  const date = isoDay(thisYear, month!, day!)
  return date && date < today ? isoDay(thisYear + 1, month!, day!) : date
}

export function parseActions(notes: string, today: string): ParsedAction[] {
  const actions: ParsedAction[] = []
  for (const line of notes.split('\n')) {
    const text = line.trim().match(actionLine)?.[1]?.trim()
    if (!text || actions.some(action => action.text === text)) {
      continue
    }
    let rest = text
    const mention = rest.match(mentionPattern)
    rest = mention ? rest.replace(mention[0], ' ') : rest
    const date = rest.match(datePattern)
    const due = date ? parseDay(date[1]!, today) : null
    rest = due && date ? rest.replace(date[0], ' ') : rest
    const title = rest.replace(/\s+/g, ' ').replace(/[\s,;.-]+$/, '').trim()
    if (title) {
      actions.push({ text, title: title.slice(0, 300), mention: mention?.[1] ?? null, due })
    }
  }
  return actions
}

function simplify(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/** An action line edited after it became a task (typo, date, mention) is still the same action when its title is. */
export function sameAction(title: string, other: string) {
  return simplify(title) === simplify(other)
}

const mentionKeys = [
  (person: { email: string }) => person.email.split('@')[0]!,
  (person: { name: string }) => person.name,
  (person: { name: string }) => person.name.split(/\s+/)[0]!
]

/** The member named by a mention: by email before the @, then full name, then first name; null when it is ambiguous. */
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

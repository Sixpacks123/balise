import { parseDay } from './notation'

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
/** As in the quick add of a task: `@` and the rest of the word, trailing punctuation left out. */
const mentionPattern = /(?:^|\s)@(\S+)/
const datePattern = /(?:^|\s)(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?)(?=\s|$|[.,;])/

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
      actions.push({ text, title: title.slice(0, 300), mention: mention?.[1]!.replace(/[.,;:!?)]+$/, '') || null, due })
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

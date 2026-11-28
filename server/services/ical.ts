/** A minimal iCalendar (RFC 5545) writer: all-day events and timed events, nothing else. */

export type CalendarEvent = {
  uid: string
  summary: string
  url?: string
  description?: string
} & ({ date: string, endDate?: string } | { at: Date, minutes: number })

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Lines are folded at 75 octets, without cutting a UTF-8 character; a continuation starts with a space. */
export function foldLine(line: string) {
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = Buffer.byteLength(char)
    if (size + bytes > (parts.length ? 74 : 75)) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += char
    size += bytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function basicDate(date: string) {
  return date.replaceAll('-', '')
}

function nextDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

function utc(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function renderCalendar(name: string, events: CalendarEvent[], now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Balise//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(name)}`]
  for (const event of events) {
    lines.push('BEGIN:VEVENT', `UID:${event.uid}`, `DTSTAMP:${utc(now)}`)
    if ('date' in event) {
      lines.push(`DTSTART;VALUE=DATE:${basicDate(event.date)}`, `DTEND;VALUE=DATE:${basicDate(nextDay(event.endDate ?? event.date))}`)
    } else {
      lines.push(`DTSTART:${utc(event.at)}`, `DTEND:${utc(new Date(event.at.getTime() + event.minutes * 60_000))}`)
    }
    lines.push(`SUMMARY:${escapeText(event.summary)}`)
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeText(event.description)}`)
    }
    if (event.url) {
      lines.push(`URL:${event.url}`)
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

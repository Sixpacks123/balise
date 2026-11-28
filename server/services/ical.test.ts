import { describe, expect, it } from 'vitest'
import { foldLine, renderCalendar } from './ical'

describe('ical', () => {
  it('writes all-day and timed events with CRLF line endings', () => {
    const ics = renderCalendar('Team', [
      { uid: 'task-1@balise', summary: 'BAL-1 Fix login', date: '2026-12-31', url: 'https://balise.example.com/projects/BAL/tasks/1' },
      { uid: 'cycle-1@balise', summary: 'Cycle: Sprint 3', date: '2026-12-01', endDate: '2026-12-14' },
      { uid: 'reminder-1@balise', summary: 'Reminder', at: new Date('2026-12-02T08:30:00Z'), minutes: 15 }
    ], new Date('2026-11-28T10:00:00.123Z'))

    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.split('\r\n').every(line => !line.includes('\n'))).toBe(true)
    expect(ics).toContain('DTSTAMP:20261128T100000Z')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261215')
    expect(ics).toContain('DTSTART:20261202T083000Z\r\nDTEND:20261202T084500Z')
  })

  it('escapes text values', () => {
    const ics = renderCalendar('A, B; C', [{ uid: 'x@balise', summary: 'a\\b, c; d\ne', date: '2026-01-01' }])
    expect(ics).toContain('X-WR-CALNAME:A\\, B\\; C')
    expect(ics).toContain('SUMMARY:a\\\\b\\, c\\; d\\ne')
  })

  it('folds long lines at 75 octets without cutting a character', () => {
    const line = `SUMMARY:${'é'.repeat(100)}`
    const folded = foldLine(line).split('\r\n')
    expect(folded.length).toBeGreaterThan(1)
    expect(folded.every(part => Buffer.byteLength(part) <= 75)).toBe(true)
    expect(folded.slice(1).every(part => part.startsWith(' '))).toBe(true)
    expect(folded.map((part, i) => i ? part.slice(1) : part).join('')).toBe(line)
  })
})

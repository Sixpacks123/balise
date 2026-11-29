import { describe, expect, it } from 'vitest'
import { parseDay, resolveMention } from './notation'

describe('parseDay', () => {
  it('reads ISO and numeric dates, day first unless told otherwise', () => {
    expect(parseDay('2027-01-15', '2026-11-25')).toBe('2027-01-15')
    expect(parseDay('15/12', '2026-11-25')).toBe('2026-12-15')
    expect(parseDay('12/15', '2026-11-25', 'month-first')).toBe('2026-12-15')
    expect(parseDay('1/2/28', '2026-11-25')).toBe('2028-02-01')
  })

  it('takes the next year for a day already past, and refuses days that do not exist', () => {
    expect(parseDay('03/01', '2026-11-25')).toBe('2027-01-03')
    expect(parseDay('25/11', '2026-11-25')).toBe('2026-11-25')
    expect(parseDay('31/02', '2026-11-25')).toBeNull()
    expect(parseDay('demain', '2026-11-25')).toBeNull()
  })
})

describe('resolveMention', () => {
  const people = [
    { userId: 'paul', email: 'pm@example.com', name: 'Paul Martin' },
    { userId: 'anne', email: 'anne@example.com', name: 'Anne Durand' },
    { userId: 'annie', email: 'annie@example.com', name: 'Anne Petit' }
  ]

  it('finds a member by email, its first part, full name or unique first name', () => {
    for (const mention of ['pm@example.com', 'pm', 'paul-martin', 'Paul Martin', 'paul', 'Paül']) {
      expect(resolveMention(mention, people)?.userId).toBe('paul')
    }
    expect(resolveMention('anne', people)?.userId).toBe('anne')
  })

  it('returns null when nothing or several match', () => {
    expect(resolveMention('nobody', people)).toBeNull()
    expect(resolveMention('anne', [people[1]!, { ...people[2]!, email: 'ap@example.com' }].map(person => ({ ...person, email: `x${person.email}` })))).toBeNull()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { localDay, weekStart } from './dates'

describe('localDay', () => {
  const timezone = process.env.TZ

  afterEach(() => {
    vi.useRealTimers()
    process.env.TZ = timezone
  })

  it('gives the local day, not the UTC one', () => {
    process.env.TZ = 'Europe/Paris'
    vi.useFakeTimers({ now: new Date('2026-11-28T23:30:00Z') })
    expect(localDay()).toBe('2026-11-29')
    expect(localDay(1)).toBe('2026-11-30')
    expect(localDay(7)).toBe('2026-12-06')
  })
})

describe('weekStart', () => {
  it('gives the Monday of the week', () => {
    expect(weekStart('2026-11-29')).toBe('2026-11-23')
    expect(weekStart('2026-11-23')).toBe('2026-11-23')
    expect(weekStart('2026-12-02')).toBe('2026-11-30')
  })
})

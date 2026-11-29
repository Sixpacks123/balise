import { describe, expect, it } from 'vitest'
import { parseActions, parseDay, resolveMention } from './actions'

describe('meeting actions', () => {
  it('reads the title, the mention and the date of each action line', () => {
    const notes = [
      '## Notes',
      'We talked about the launch.',
      '- Action : préparer la démo @paul 05/12',
      '* action: send the minutes',
      '1. **Action:** book the room @Marie-Claire 2027-01-08.',
      'Not an action: nothing here'
    ].join('\n')
    expect(parseActions(notes, '2026-11-29')).toEqual([
      { text: 'préparer la démo @paul 05/12', title: 'préparer la démo', mention: 'paul', due: '2026-12-05' },
      { text: 'send the minutes', title: 'send the minutes', mention: null, due: null },
      { text: 'book the room @Marie-Claire 2027-01-08.', title: 'book the room', mention: 'Marie-Claire', due: '2027-01-08' }
    ])
  })

  it('keeps one action per text and skips empty ones', () => {
    expect(parseActions('Action: call Bob\nAction: call Bob\nAction: @paul', '2026-11-29').map(action => action.title)).toEqual(['call Bob'])
  })

  it('takes the next such day when the year is missing, and leaves invalid dates in the title', () => {
    expect(parseDay('05/01', '2026-11-29')).toBe('2027-01-05')
    expect(parseDay('29/11', '2026-11-29')).toBe('2026-11-29')
    expect(parseDay('3/2/27', '2026-11-29')).toBe('2027-02-03')
    expect(parseActions('Action: fix 31/02', '2026-11-29')).toEqual([{ text: 'fix 31/02', title: 'fix 31/02', mention: null, due: null }])
  })

  it('finds the member of a mention only when one matches', () => {
    const people = [
      { userId: '1', name: 'Paul Martin', email: 'pmartin@acme.io' },
      { userId: '2', name: 'Paul Durand', email: 'paul@acme.io' },
      { userId: '3', name: 'Élodie Roy', email: 'eroy@acme.io' }
    ]
    expect(resolveMention('paul', people)?.userId).toBe('2')
    expect(resolveMention('elodie', people)?.userId).toBe('3')
    expect(resolveMention('PaulMartin', people)?.userId).toBe('1')
    expect(resolveMention('nobody', people)).toBeNull()
    expect(resolveMention('roy', [...people, { userId: '4', name: 'Roy', email: 'r1@acme.io' }, { userId: '5', name: 'Roy', email: 'r2@acme.io' }])).toBeNull()
  })
})

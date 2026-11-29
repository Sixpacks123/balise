import { describe, expect, it } from 'vitest'
import { parseActions } from './actions'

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

  it('reads a date only with a two or four digit year, as the quick add does', () => {
    expect(parseActions('Action: fix 31/02', '2026-11-29')).toEqual([{ text: 'fix 31/02', title: 'fix 31/02', mention: null, due: null }])
    expect(parseActions('Action: ship 1/2/202', '2026-11-29')[0]).toMatchObject({ title: 'ship 1/2/202', due: null })
    expect(parseActions('Action: ship 3/2/27', '2026-11-29')[0]).toMatchObject({ title: 'ship', due: '2027-02-03' })
  })

  it('takes the mention as the quick add does, email included and punctuation left out', () => {
    expect(parseActions('Action: call the bank @paul.', '2026-11-29')[0]).toMatchObject({ title: 'call the bank', mention: 'paul' })
    expect(parseActions('Action: call @paul@acme.io', '2026-11-29')[0]).toMatchObject({ title: 'call', mention: 'paul@acme.io' })
  })
})

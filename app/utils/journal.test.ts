import { describe, expect, it } from 'vitest'
import { addDays, dailyMarkdown, journalMarkdown, previousWorkday, weekStart, type JournalFormat } from './journal'

const format: JournalFormat = {
  t: (key, values) => values ? `${key}${JSON.stringify(values)}` : key,
  day: date => `<${date}>`
}

const project = { key: 'BAL', name: 'Balise', tasks: [], mergeRequests: [], commits: [] }

const friday = {
  date: '2026-11-27',
  note: '',
  projects: [{
    ...project,
    tasks: [{ ref: 'BAL-1', title: 'Export', actions: ['created', 'done'] }],
    mergeRequests: [{ iid: '42', title: 'Export', url: 'https://gitlab.test/mr/42', actions: ['merged'] }],
    commits: [{ sha: 'abcdef12', title: 'Fix', url: 'https://gitlab.test/c/1', branch: 'main' }, { sha: '12abcdef', title: 'Docs', url: 'https://gitlab.test/c/2', branch: 'main' }]
  }]
}
const monday = { date: '2026-11-30', note: 'Call with the client', projects: [] }

describe('journal days', () => {
  it('counts days across months and finds the week and the previous working day', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-03-29', -1)).toBe('2026-03-28')
    expect(weekStart('2026-11-29')).toBe('2026-11-23')
    expect(weekStart('2026-11-30')).toBe('2026-11-30')
    expect(previousWorkday('2026-11-30')).toBe('2026-11-27')
    expect(previousWorkday('2026-11-29')).toBe('2026-11-27')
    expect(previousWorkday('2026-11-27')).toBe('2026-11-26')
  })
})

describe('journal markdown', () => {
  it('writes the daily: yesterday, today with the note, and blockers', () => {
    expect(dailyMarkdown(format, friday, monday, [{ ref: 'BAL-3', title: 'Front', blockedBy: ['BAL-2'] }])).toBe([
      '**journal.daily.yesterday{"day":"<2026-11-27>"}**',
      '- BAL-1 Export: journal.actions.task.created, journal.actions.task.done',
      '- !42 Export (Balise): journal.actions.mergeRequest.merged',
      '- journal.commitCount{"count":2,"project":"Balise"}',
      '',
      '**journal.daily.today**',
      'Call with the client',
      '',
      '**journal.daily.blockers**',
      '- BAL-3 Front (journal.blockedBy{"refs":"BAL-2"})'
    ].join('\n'))
    expect(dailyMarkdown(format, monday, { ...monday, note: '' }, [])).toContain('**journal.daily.today**\n- journal.daily.none')
  })

  it('exports a period with links, leaving out empty days', () => {
    const empty = { date: '2026-11-28', note: '', projects: [] }
    expect(journalMarkdown(format, '2026-11-27', '2026-11-30', [friday, empty, monday])).toBe(`# journal.export.heading{"from":"<2026-11-27>","to":"<2026-11-30>"}

## <2026-11-27>

### Balise (BAL)
- BAL-1 Export: journal.actions.task.created, journal.actions.task.done
- [!42 Export](https://gitlab.test/mr/42): journal.actions.mergeRequest.merged
- [\`abcdef12\`](https://gitlab.test/c/1) Fix
- [\`12abcdef\`](https://gitlab.test/c/2) Docs

## <2026-11-30>

### journal.note.title
Call with the client
`)
    expect(journalMarkdown(format, '2026-11-28', '2026-11-28', [empty])).toContain('journal.empty.title')
  })
})

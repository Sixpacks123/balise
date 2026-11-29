import { describe, expect, it } from 'vitest'
import { isTimeZone, memberHandle, parseQuickTask, quickHandle, quickTaskSchema, resolveQuickTask, todayIn } from './quick-task'

// A Wednesday.
const today = '2026-11-25'

describe('parseQuickTask', () => {
  it('reads the assignee, label, priority and date out of the title', () => {
    expect(parseQuickTask('Corriger le login demain @paul #bug !p1', today, 'fr')).toMatchObject({
      title: 'Corriger le login',
      assignee: 'paul',
      labels: ['bug'],
      priority: 'urgent',
      due: '2026-11-26',
      milestone: null
    })
  })

  it('gives the position of each token, to highlight it', () => {
    const text = 'Fix @paul tomorrow'
    expect(parseQuickTask(text, today).tokens.map(token => [token.kind, text.slice(token.start, token.end)])).toEqual([['assignee', '@paul'], ['due', 'tomorrow']])
  })

  it('keeps several labels and the milestone, once each', () => {
    expect(parseQuickTask('Release ^beta #front #api #Front', today)).toMatchObject({ title: 'Release', labels: ['front', 'api'], milestone: 'beta' })
  })

  it.each([
    ['!p1', 'urgent'], ['!urgent', 'urgent'], ['!Urgente', 'urgent'],
    ['!p2', 'high'], ['!haute', 'high'], ['!élevée', 'high'],
    ['!p3', 'medium'], ['!moyenne', 'medium'],
    ['!p4', 'low'], ['!low', 'low'], ['!basse', 'low']
  ])('reads the priority %s', (word, priority) => {
    expect(parseQuickTask(`Task ${word}`, today)).toMatchObject({ title: 'Task', priority })
  })

  it.each([
    ['aujourd\'hui', '2026-11-25'], ['aujourd’hui', '2026-11-25'], ['today', '2026-11-25'],
    ['demain', '2026-11-26'], ['tomorrow', '2026-11-26'], ['après-demain', '2026-11-27'],
    ['vendredi', '2026-11-27'], ['friday', '2026-11-27'], ['mercredi', '2026-12-02'], ['lundi', '2026-11-30'],
    ['vendredi prochain', '2026-12-04'], ['next friday', '2026-12-04'], ['Lundi prochain', '2026-11-30'],
    ['dans 3 jours', '2026-11-28'], ['in 3 days', '2026-11-28'], ['in a week', '2026-12-02'], ['dans 2 semaines', '2026-12-09'],
    ['dans un mois', '2026-12-25'], ['in 3 months', '2027-02-25'],
    ['2027-01-15', '2027-01-15']
  ])('reads the date %s', (words, due) => {
    expect(parseQuickTask(`Appeler ${words} @paul`, today)).toMatchObject({ title: 'Appeler', due })
  })

  it('reads a numeric date in the order of the locale, this year or the next', () => {
    expect(parseQuickTask('Task 15/12', today, 'fr').due).toBe('2026-12-15')
    expect(parseQuickTask('Task 12/15', today, 'en').due).toBe('2026-12-15')
    expect(parseQuickTask('Task 03/01', today, 'fr').due).toBe('2027-01-03')
    expect(parseQuickTask('Task 1/2/28', today, 'fr').due).toBe('2028-02-01')
    expect(parseQuickTask('Task 25/11', today, 'fr').due).toBe('2026-11-25')
  })

  it('reads a short numeric date after a word that introduces it, or at the end of the line', () => {
    expect(parseQuickTask('Migrer 1/3 des tests', today, 'fr')).toMatchObject({ title: 'Migrer 1/3 des tests', due: null })
    expect(parseQuickTask('Livrer le 15/12 aux clients', today, 'fr')).toMatchObject({ title: 'Livrer aux clients', due: '2026-12-15' })
    expect(parseQuickTask('Ship by 12/15 to clients', today, 'en')).toMatchObject({ title: 'Ship to clients', due: '2026-12-15' })
    expect(parseQuickTask('Corriger 15/12 @paul #bug', today, 'fr')).toMatchObject({ title: 'Corriger', due: '2026-12-15' })
    expect(parseQuickTask('Migrer 15/12/2027 des tests', today, 'fr')).toMatchObject({ title: 'Migrer des tests', due: '2027-12-15' })
  })

  it('adds months up to the last day of the month', () => {
    expect(parseQuickTask('Task in 1 month', '2027-01-31').due).toBe('2027-02-28')
  })

  it('leaves ambiguous or unknown words in the title', () => {
    expect(parseQuickTask('Task 15/12', today, 'en')).toMatchObject({ title: 'Task 15/12', due: null })
    expect(parseQuickTask('Task 31/02', today, 'fr')).toMatchObject({ title: 'Task 31/02', due: null })
    expect(parseQuickTask('Préparer la réunion de lundi', today)).toMatchObject({ title: 'Préparer la réunion de lundi', due: null })
    expect(parseQuickTask('Review the notes of monday', today)).toMatchObject({ title: 'Review the notes of monday', due: null })
    expect(parseQuickTask('Fix #123 !important in many days', today)).toMatchObject({ title: 'Fix #123 !important in many days', labels: [], priority: null, due: null })
    expect(parseQuickTask('Mail paul@example.com about C# constructor toString', today)).toMatchObject({ title: 'Mail paul@example.com about C# constructor toString', assignee: null, due: null })
  })

  it('keeps a second assignee, priority, date or milestone in the title', () => {
    expect(parseQuickTask('Pair @paul @anne !p1 !p2 demain vendredi ^beta ^rc', today, 'fr')).toMatchObject({
      title: 'Pair @anne !p2 vendredi ^rc',
      assignee: 'paul',
      priority: 'urgent',
      due: '2026-11-26',
      milestone: 'beta'
    })
  })

  it('reads a token followed by punctuation', () => {
    expect(parseQuickTask('Call @paul, tomorrow.', today)).toMatchObject({ title: 'Call', assignee: 'paul', due: '2026-11-26' })
  })

  it('leaves an empty title when the line only has tokens', () => {
    const task = parseQuickTask('@paul demain', today)
    expect(task.title).toBe('')
    expect(quickTaskSchema.safeParse(task).success).toBe(false)
  })
})

describe('resolveQuickTask', () => {
  const directory = {
    selfId: 'me-id',
    members: [
      { userId: 'paul-id', email: 'paul@example.com', name: 'Paul Martin' },
      { userId: 'anne-id', email: 'anne@example.com', name: 'Anne' },
      { userId: 'anne2-id', email: 'anne@other.org', name: 'Anne' }
    ],
    labels: [{ id: 'bug-id', name: 'Bug' }, { id: 'review-id', name: 'Needs review' }],
    milestones: [{ id: 'beta-id', name: 'Bêta 1' }]
  }

  it('finds members by email or its first part, full name, first name, and "me"', () => {
    for (const name of ['paul', 'Paul-Martin', 'paul@example.com']) {
      expect(resolveQuickTask({ assignee: name, labels: [], milestone: null }, directory).assigneeId).toBe('paul-id')
    }
    expect(resolveQuickTask({ assignee: 'moi', labels: [], milestone: null }, directory).assigneeId).toBe('me-id')
    const byFirstName = { ...directory, members: [{ userId: 'paul-id', email: 'pm@example.com', name: 'Paul Martin' }, { userId: 'pia-id', email: 'pia@example.com', name: 'Pia Martin' }] }
    expect(resolveQuickTask({ assignee: 'paul', labels: [], milestone: null }, byFirstName).assigneeId).toBe('paul-id')
    const twoPauls = { ...directory, members: [...byFirstName.members, { userId: 'paul2-id', email: 'pd@example.com', name: 'Paul Durand' }] }
    expect(resolveQuickTask({ assignee: 'paul', labels: [], milestone: null }, twoPauls).unresolved).toEqual(['@paul'])
  })

  it('finds labels and milestones by handle', () => {
    expect(resolveQuickTask({ assignee: null, labels: ['bug', 'needs-review'], milestone: 'beta-1' }, directory)).toEqual({
      assigneeId: null,
      labelIds: ['bug-id', 'review-id'],
      milestoneId: 'beta-id',
      unresolved: []
    })
  })

  it('reports what matches no one, or several', () => {
    expect(resolveQuickTask({ assignee: 'anne', labels: ['feature'], milestone: 'v2' }, directory).unresolved).toEqual(['@anne', '#feature', '^v2'])
    expect(resolveQuickTask({ assignee: 'anne@other.org', labels: [], milestone: null }, directory).assigneeId).toBe('anne2-id')
  })

  it('names a member by the shortest handle that is not ambiguous', () => {
    expect(memberHandle(directory.members[0]!, directory.members)).toBe('paul')
    const durand = { userId: 'pd-id', email: 'pd@example.com', name: 'Paul Durand' }
    expect(memberHandle(durand, [...directory.members, durand])).toBe('paul-durand')
    expect(memberHandle(directory.members[1]!, directory.members)).toBe('anne@example.com')
  })
})

describe('helpers', () => {
  it('writes names as handles', () => {
    expect(quickHandle(' Équipe  Front ')).toBe('equipe-front')
  })

  it('gives the date in a time zone', () => {
    const now = new Date('2026-11-25T23:30:00Z')
    expect(todayIn('UTC', now)).toBe('2026-11-25')
    expect(todayIn('Europe/Paris', now)).toBe('2026-11-26')
    expect(isTimeZone('Europe/Paris')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
  })
})

/** Days are `YYYY-MM-DD` strings; counting them in UTC keeps daylight saving time out of the way. */
export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

/** Monday of the week of a day. */
export function weekStart(day: string) {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
}

/** The working day before: Friday for a Monday or a weekend day. */
export function previousWorkday(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  return addDays(day, weekday === 1 ? -3 : weekday === 0 ? -2 : -1)
}

type Work = {
  tasks: { ref: string, title: string, actions: string[] }[]
  mergeRequests: { iid: string, title: string, url: string, actions: string[] }[]
  commits: { sha: string, title: string, url: string, branch: string | null }[]
}
type Day = { date: string, note: string, projects: (Work & { key: string, name: string })[] }
type Blocked = { ref: string, title: string, blockedBy: string[] }

/** Translation and day formatting of the current locale, from `useI18n`. */
export type JournalFormat = {
  t: (key: string, values?: Record<string, unknown>, plural?: number) => string
  day: (date: string) => string
}

function actions(format: JournalFormat, kind: 'task' | 'mergeRequest', list: string[]) {
  return list.map(action => format.t(`journal.actions.${kind}.${action}`)).join(', ')
}

/** Short lines for a daily: each task and merge request, commits counted by project. */
function dailyLines(format: JournalFormat, day: Day) {
  const lines = day.projects.flatMap(project => [
    ...project.tasks.map(task => `- ${task.ref} ${task.title}: ${actions(format, 'task', task.actions)}`),
    ...project.mergeRequests.map(m => `- !${m.iid} ${m.title} (${project.name}): ${actions(format, 'mergeRequest', m.actions)}`),
    ...project.commits.length ? [`- ${format.t('journal.commitCount', { count: project.commits.length, project: project.name }, project.commits.length)}`] : []
  ])
  return day.note.trim() ? [...lines, day.note.trim()] : lines
}

/** Yesterday, today and blockers, ready to paste in the team chat. */
export function dailyMarkdown(format: JournalFormat, yesterday: Day, today: Day, blocked: Blocked[]) {
  const none = `- ${format.t('journal.daily.none')}`
  const section = (title: string, lines: string[]) => [`**${title}**`, ...lines.length ? lines : [none]].join('\n')
  return [
    section(format.t('journal.daily.yesterday', { day: format.day(yesterday.date) }), dailyLines(format, yesterday)),
    section(format.t('journal.daily.today'), dailyLines(format, today)),
    section(format.t('journal.daily.blockers'), blocked.map(task => `- ${task.ref} ${task.title} (${format.t('journal.blockedBy', { refs: task.blockedBy.join(', ') })})`))
  ].join('\n\n')
}

/** The whole period with links, for a client report: one section per day, then per project. Empty days are left out. */
export function journalMarkdown(format: JournalFormat, from: string, to: string, days: Day[]) {
  const sections = days.filter(day => day.note.trim() || day.projects.length).map(day => [
    `## ${format.day(day.date)}`,
    ...day.projects.map(project => [
      `### ${project.name} (${project.key})`,
      ...project.tasks.map(task => `- ${task.ref} ${task.title}: ${actions(format, 'task', task.actions)}`),
      ...project.mergeRequests.map(m => `- [!${m.iid} ${m.title}](${m.url}): ${actions(format, 'mergeRequest', m.actions)}`),
      ...project.commits.map(commit => `- [\`${commit.sha}\`](${commit.url}) ${commit.title}`)
    ].join('\n')),
    ...day.note.trim() ? [`### ${format.t('journal.note.title')}\n${day.note.trim()}`] : []
  ].join('\n\n'))
  return [`# ${format.t('journal.export.heading', { from: format.day(from), to: format.day(to) })}`, ...sections.length ? sections : [format.t('journal.empty.title')]].join('\n\n') + '\n'
}

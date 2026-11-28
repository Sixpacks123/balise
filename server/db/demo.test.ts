import { describe, expect, it } from 'vitest'
import { demoWorkspaces, type DemoTask } from './demo'

function flatten(tasks: DemoTask[]): DemoTask[] {
  return tasks.flatMap(task => [task, ...flatten(task.subtasks ?? [])])
}

describe('demo data', () => {
  for (const workspace of demoWorkspaces) {
    it(`references only what exists in ${workspace.name}`, () => {
      const roles = new Map(workspace.members)
      const labels = new Set(workspace.labels.map(([name]) => name))
      expect(roles.get(workspace.members[0]![0])).toBe('owner')
      expect(roles.get('demo')).toBeDefined()
      for (const project of workspace.projects) {
        const milestones = new Set(project.milestones.map(m => m.name))
        const releases = new Set(project.releases.map(r => r.name))
        for (const task of flatten(project.tasks)) {
          if (task.assignee) {
            expect(['owner', 'admin', 'member'], `${task.title}: assignee can edit`).toContain(roles.get(task.assignee))
          }
          for (const [author] of task.comments ?? []) {
            expect(['owner', 'admin', 'member'], `${task.title}: comment author can edit`).toContain(roles.get(author))
          }
          for (const label of task.labels ?? []) {
            expect(labels, task.title).toContain(label)
          }
          if (task.milestone) {
            expect(milestones, task.title).toContain(task.milestone)
          }
          for (const release of task.releases ?? []) {
            expect(releases, task.title).toContain(release)
          }
          if (task.cycle) {
            expect(project.cycles, task.title).toBe(true)
          }
        }
      }
    })
  }
})

import * as z from 'zod'
import { taskPriorities, type TaskPriority } from './tasks'

export const templateLocales = ['en', 'fr'] as const
export type TemplateLocale = typeof templateLocales[number]

const name = z.string().trim().min(1).max(100)
const subtasks = z.array(z.string().trim().min(1).max(300)).max(50)

export const createTaskTemplateSchema = z.object({
  name,
  titlePrefix: z.string().max(50).default('').describe('Put before the title, e.g. "[Bug] "'),
  description: z.string().max(20000).default('').describe('Markdown'),
  priority: z.enum(taskPriorities).default('none'),
  labelIds: z.array(z.uuid()).max(20).default([]),
  subtasks: subtasks.default([]).describe('Titles of the subtasks created with the task')
})

export const updateTaskTemplateSchema = z.object({
  name: name.optional(),
  titlePrefix: z.string().max(50).optional(),
  description: z.string().max(20000).optional(),
  priority: z.enum(taskPriorities).optional(),
  labelIds: z.array(z.uuid()).max(20).optional(),
  subtasks: subtasks.optional()
})

export const defaultTaskTemplatesSchema = z.object({
  locale: z.enum(templateLocales).default('en')
})

export const createProjectTemplateSchema = z.object({
  projectId: z.uuid(),
  name,
  description: z.string().max(5000).default('')
})

export const updateProjectTemplateSchema = z.object({
  name: name.optional(),
  description: z.string().max(5000).optional()
}).refine(input => input.name !== undefined || input.description !== undefined, 'Nothing to update')

export const templateParamsSchema = z.object({
  workspaceId: z.uuid(),
  templateId: z.uuid()
})

export type CreateTaskTemplateInput = z.output<typeof createTaskTemplateSchema>
export type UpdateTaskTemplateInput = z.output<typeof updateTaskTemplateSchema>
export type CreateProjectTemplateInput = z.output<typeof createProjectTemplateSchema>
export type UpdateProjectTemplateInput = z.output<typeof updateProjectTemplateSchema>

type TemplateTask = { title: string, description: string, priority: TaskPriority, labelIds: string[] }

/** What a project template copies from its project: no assignee, due date or status. */
export type ProjectTemplateContent = {
  /** offsetDays: target date, in days after the day the project is created. */
  milestones: { name: string, description: string, offsetDays: number | null }[]
  /** milestone: index in milestones. */
  tasks: (TemplateTask & { milestone: number | null, subtasks: TemplateTask[] })[]
}

/** The fields a task template fills in a new task. The prefix is not added twice. */
export function applyTaskTemplate(template: { titlePrefix: string, description: string, priority: TaskPriority, labelIds: string[] }, task: { title: string, description: string, priority: TaskPriority, labelIds: string[] }) {
  return {
    title: task.title.startsWith(template.titlePrefix) ? task.title : `${template.titlePrefix}${task.title}`,
    description: task.description || template.description,
    priority: task.priority === 'none' ? template.priority : task.priority,
    labelIds: [...new Set([...template.labelIds, ...task.labelIds])]
  }
}

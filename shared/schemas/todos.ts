import * as z from 'zod'
import { taskPriorities, taskStatuses } from './tasks'

const title = z.string().trim().min(1).max(300)
const notes = z.string().max(20000)
const dueDate = z.iso.date().nullable()

export const createTodoSchema = z.object({
  title,
  notes: notes.default(''),
  dueDate: dueDate.default(null)
})

export const updateTodoSchema = z.object({
  title: title.optional(),
  notes: notes.optional(),
  dueDate: dueDate.optional(),
  done: z.boolean().optional()
})

export const todoQuerySchema = z.object({
  done: z.stringbool().default(false)
})

export const todoParamsSchema = z.object({
  workspaceId: z.uuid(),
  todoId: z.uuid()
})

export const convertTodoSchema = z.object({
  projectId: z.uuid(),
  status: z.enum(taskStatuses).default('todo'),
  priority: z.enum(taskPriorities).default('none')
})

export type CreateTodoInput = z.output<typeof createTodoSchema>
export type UpdateTodoInput = z.output<typeof updateTodoSchema>
export type ConvertTodoInput = z.output<typeof convertTodoSchema>

import * as z from 'zod'

/** Decisions are not a kind of note: they go in the decision log of the project. */
export const noteKinds = ['fact', 'convention', 'pitfall'] as const
export const noteMaxLength = 1000

export type NoteKind = typeof noteKinds[number]

const body = z.string().trim().min(1).max(noteMaxLength)

export const createNoteSchema = z.object({
  projectId: z.uuid(),
  kind: z.enum(noteKinds).default('fact'),
  body,
  taskId: z.uuid().nullable().default(null),
  replacesId: z.uuid().nullable().default(null)
})

export const updateNoteSchema = z.object({
  kind: z.enum(noteKinds),
  body,
  taskId: z.uuid().nullable(),
  supersededById: z.uuid().nullable()
}).partial().refine(value => Object.values(value).some(v => v !== undefined), { message: 'Nothing to update' })

export const noteQuerySchema = z.object({
  projectId: z.uuid()
})

export const noteParamsSchema = z.object({
  workspaceId: z.uuid(),
  noteId: z.uuid()
})

export type CreateNoteInput = z.output<typeof createNoteSchema>
export type UpdateNoteInput = z.output<typeof updateNoteSchema>

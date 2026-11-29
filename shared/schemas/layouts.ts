import * as z from 'zod'

/** Column ids of the task table: built-in columns, and later custom fields. */
const columnId = z.string().regex(/^[\w:-]{1,60}$/)

/** Bounds of a column width, in pixels. */
export const columnWidth = { min: 48, max: 1200 }

export const tableLayoutSchema = z.object({
  /** Column ids in display order; columns left out keep their default place after these. */
  order: z.array(columnId).max(100).default([]),
  hidden: z.array(columnId).max(100).default([]),
  /** Widths in pixels. */
  widths: z.record(columnId, z.number().int().min(columnWidth.min).max(columnWidth.max)).default({})
})

export const tableLayoutQuerySchema = z.object({
  projectId: z.uuid().optional()
})

export const saveTableLayoutSchema = tableLayoutSchema.extend({
  projectId: z.uuid().nullable().default(null)
})

export type TableLayout = z.output<typeof tableLayoutSchema>

export const emptyTableLayout = (): TableLayout => ({ order: [], hidden: [], widths: {} })

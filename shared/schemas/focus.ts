import * as z from 'zod'

export const setFocusSchema = z.object({
  taskId: z.uuid()
})

export type SetFocusInput = z.output<typeof setFocusSchema>

import * as z from 'zod'

export const createAbsenceSchema = z.object({
  /** Admins may declare the absence of another member; the signed-in member by default. */
  userId: z.uuid().optional(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  note: z.string().trim().max(200).default('')
}).refine(absence => absence.endDate >= absence.startDate, { message: 'The absence ends before it starts', path: ['endDate'] })

export const absenceParamsSchema = z.object({
  workspaceId: z.uuid(),
  absenceId: z.uuid()
})

export const workloadQuerySchema = z.object({
  today: z.iso.date().optional().describe('Local day of the reader, YYYY-MM-DD; the day of the server (UTC) by default')
})

export type CreateAbsenceInput = z.output<typeof createAbsenceSchema>

/** The absence of a member that covers a date, if any. */
export function absenceOn<T extends { userId: string, startDate: string, endDate: string }>(absences: T[], userId: string, date: string) {
  return absences.find(absence => absence.userId === userId && absence.startDate <= date && date <= absence.endDate)
}

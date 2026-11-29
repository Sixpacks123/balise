import * as z from 'zod'
import { isTimeZone } from '../quick-task'

export const whatsNextQuerySchema = z.object({
  timeZone: z.string().min(1).max(64).refine(isTimeZone, 'Unknown time zone').default('UTC').describe('IANA time zone that today is read in, e.g. Europe/Paris')
})

export type WhatsNextQuery = z.output<typeof whatsNextQuerySchema>

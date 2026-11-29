import { describe, expect, it } from 'vitest'
import { updateMeetingSchema } from './meetings'

describe('updateMeetingSchema', () => {
  it('leaves out the fields that are not sent', () => {
    expect(updateMeetingSchema.parse({ notes: 'Done.' })).toEqual({ notes: 'Done.' })
  })
})

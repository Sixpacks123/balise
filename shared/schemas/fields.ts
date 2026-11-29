import * as z from 'zod'
import { labelColors, type FieldValue } from './tasks'

export const customFieldTypes = ['text', 'number', 'date', 'select', 'multi_select', 'checkbox', 'url', 'member'] as const

export type CustomFieldType = typeof customFieldTypes[number]

export const fieldOptionSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  label: z.string().trim().min(1).max(60),
  color: z.enum(labelColors).default('neutral')
})

export type FieldOption = z.output<typeof fieldOptionSchema>

export type { FieldValue } from './tasks'

const fieldName = z.string().trim().min(1).max(40)
const options = z.array(fieldOptionSchema).max(50)

export const createFieldSchema = z.object({
  name: fieldName,
  type: z.enum(customFieldTypes),
  options: options.default([])
})

export const updateFieldSchema = z.object({
  name: fieldName.optional(),
  options: options.optional(),
  position: z.number().finite().optional()
}).refine(value => Object.values(value).some(field => field !== undefined), { message: 'Nothing to update' })

export const fieldParamsSchema = z.object({
  workspaceId: z.uuid(),
  projectId: z.uuid(),
  fieldId: z.uuid()
})

/** The value schema of one field type. */
export function fieldValueSchema(field: { type: CustomFieldType, options: FieldOption[] }): z.ZodType<FieldValue> {
  const optionId = z.string().refine(id => field.options.some(option => option.id === id), 'Unknown option')
  switch (field.type) {
    case 'text': return z.string().trim().min(1).max(2000)
    case 'number': return z.number().finite()
    case 'date': return z.iso.date()
    case 'select': return optionId
    case 'multi_select': return z.array(optionId).min(1).max(50).transform(ids => [...new Set(ids)])
    case 'checkbox': return z.boolean()
    case 'url': return z.url({ protocol: /^https?$/ }).max(2000)
    case 'member': return z.uuid()
  }
}

export type CreateFieldInput = z.input<typeof createFieldSchema>
export type NewField = z.output<typeof createFieldSchema>
export type UpdateFieldInput = z.output<typeof updateFieldSchema>

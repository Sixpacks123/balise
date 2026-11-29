import * as z from 'zod'

export const onboardingSteps = ['project', 'member', 'task', 'milestone', 'gitlab', 'token'] as const
export type OnboardingStep = typeof onboardingSteps[number]

export const exampleLocales = ['en', 'fr'] as const

export const createExampleProjectSchema = z.object({
  locale: z.enum(exampleLocales).default('en')
})

export const updateOnboardingSchema = z.object({
  hidden: z.boolean()
})

export type ExampleLocale = typeof exampleLocales[number]

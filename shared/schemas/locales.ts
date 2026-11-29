/** Languages of the interface, and of the texts the server writes (push, calendar feeds, release notes) */
export const locales = ['en', 'fr'] as const
export type Locale = typeof locales[number]

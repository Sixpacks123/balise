import * as z from 'zod'

export const favoriteKinds = ['project', 'task', 'saved_filter'] as const
export const recentKinds = ['project', 'task'] as const

export const addFavoriteSchema = z.object({
  kind: z.enum(favoriteKinds),
  itemId: z.uuid()
})

export const reorderFavoritesSchema = z.object({
  ids: z.array(z.uuid()).max(200)
})

export const recordRecentSchema = z.object({
  kind: z.enum(recentKinds),
  itemId: z.uuid()
})

export const favoriteParamsSchema = z.object({
  workspaceId: z.uuid(),
  favoriteId: z.uuid()
})

export type FavoriteKind = typeof favoriteKinds[number]
export type AddFavoriteInput = z.output<typeof addFavoriteSchema>
export type RecordRecentInput = z.output<typeof recordRecentSchema>

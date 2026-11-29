import type { ReportWeather } from '#shared/schemas/status-reports'

export const weatherMeta: Record<ReportWeather, { emoji: string, color: 'success' | 'warning' | 'error' }> = {
  sunny: { emoji: '☀️', color: 'success' },
  cloudy: { emoji: '⛅', color: 'warning' },
  stormy: { emoji: '⛈️', color: 'error' }
}

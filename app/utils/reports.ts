import type { ReportWeather } from '#shared/schemas/status-reports'

export const weatherMeta: Record<ReportWeather, { emoji: string, color: 'success' | 'warning' | 'error' }> = {
  sunny: { emoji: '☀️', color: 'success' },
  cloudy: { emoji: '⛅', color: 'warning' },
  stormy: { emoji: '⛈️', color: 'error' }
}

/** "21 Nov 2026 – 27 Nov 2026" in the language of the interface. */
export function reportPeriod(report: { periodStart: string, periodEnd: string }, locale: string) {
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const day = (value: string) => format.format(new Date(`${value}T00:00:00`))
  return `${day(report.periodStart)} – ${day(report.periodEnd)}`
}

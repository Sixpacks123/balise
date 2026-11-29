export function shortDate(date: string, locale: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
}

/** Local calendar day as `YYYY-MM-DD`, `offset` days from today or `from`: due dates are local days, not UTC ones. */
export function localDay(offset = 0, from = new Date()) {
  const date = new Date(from)
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Monday of the week of a `YYYY-MM-DD` day. */
export function weekStart(day: string) {
  const date = new Date(`${day}T00:00:00`)
  return localDay(-((date.getDay() + 6) % 7), date)
}

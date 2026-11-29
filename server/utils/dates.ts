/** UTC calendar day as `YYYY-MM-DD`. */
export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

/** Local calendar day of the browser (`YYYY-MM-DD`), which moves on at midnight. Requests using it run on the client only. */
export function useLocalDay() {
  const today = ref(localDay())
  if (import.meta.client) {
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const midnight = new Date()
      midnight.setHours(24, 0, 1, 0)
      timer = setTimeout(() => {
        today.value = localDay()
        schedule()
      }, midnight.getTime() - Date.now())
    }
    schedule()
    onScopeDispose(() => clearTimeout(timer))
  }
  return today
}

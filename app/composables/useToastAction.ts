/**
 * Runs a mutation from a component: its error, or the success message when given, is shown as a toast.
 * `run` resolves to whether the mutation succeeded, and `busy` is true while one is running.
 */
export function useToastAction() {
  const toast = useToast()
  const busy = ref(false)

  async function run(action: () => Promise<unknown>, success?: string) {
    busy.value = true
    try {
      await action()
      if (success) {
        toast.add({ title: success, color: 'success' })
      }
      return true
    } catch (error) {
      toast.add({ title: errorMessage(error), color: 'error' })
      return false
    } finally {
      busy.value = false
    }
  }

  return { run, busy }
}

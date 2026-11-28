export function errorMessage(error: unknown) {
  const data = (error as { data?: { message?: string } })?.data
  return data?.message ?? 'Something went wrong'
}

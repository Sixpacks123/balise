/** Decimal units, like the size limit of the server. */
const units = [[1000 * 1000, 'megabyte'], [1000, 'kilobyte'], [1, 'byte']] as const

export function fileSize(bytes: number, locale: string) {
  const [factor, unit] = units.find(([factor]) => bytes >= factor) ?? units[2]
  return new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(bytes / factor)
}

export function fileIcon(contentType: string) {
  if (contentType.startsWith('image/')) return 'i-lucide-file-image'
  if (contentType === 'text/csv' || contentType.includes('spreadsheet')) return 'i-lucide-file-spreadsheet'
  if (contentType.includes('presentation')) return 'i-lucide-presentation'
  if (contentType === 'application/zip') return 'i-lucide-file-archive'
  if (contentType === 'application/pdf' || contentType.includes('text')) return 'i-lucide-file-text'
  return 'i-lucide-file'
}

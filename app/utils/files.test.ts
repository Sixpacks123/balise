import { describe, expect, it } from 'vitest'
import { fileIcon, fileSize } from './files'

describe('files', () => {
  it('formats a size in the largest fitting unit', () => {
    expect(fileSize(0, 'en')).toBe('0 byte')
    expect(fileSize(1536, 'en')).toBe('1.5 kB')
    expect(fileSize(3 * 1024 * 1024, 'fr')).toMatch(/^3\sMo$/)
  })

  it('picks an icon from the type', () => {
    expect(fileIcon('image/png')).toBe('i-lucide-file-image')
    expect(fileIcon('text/csv')).toBe('i-lucide-file-spreadsheet')
    expect(fileIcon('application/vnd.oasis.opendocument.text')).toBe('i-lucide-file-text')
    expect(fileIcon('application/octet-stream')).toBe('i-lucide-file')
  })
})

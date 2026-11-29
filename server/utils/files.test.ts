import { describe, expect, it } from 'vitest'
import { contentDisposition, fileHeaders } from './files'

describe('file responses', () => {
  it('names the attachment in ASCII and in UTF-8', () => {
    expect(contentDisposition('Compte rendu été.pdf')).toBe('attachment; filename="Compte rendu _t_.pdf"; filename*=UTF-8\'\'Compte%20rendu%20%C3%A9t%C3%A9.pdf')
    expect(contentDisposition('say "hi"\\(1)*\'.txt')).toBe('attachment; filename="say _hi__(1)*\'.txt"; filename*=UTF-8\'\'say%20%22hi%22%5C%281%29%2A%27.txt')
  })

  it('never lets the browser render the file', () => {
    expect(fileHeaders({ name: 'page.html', size: 12, contentType: 'application/octet-stream' })).toEqual({
      'Content-Type': 'application/octet-stream',
      'Content-Length': '12',
      'Content-Disposition': 'attachment; filename="page.html"; filename*=UTF-8\'\'page.html',
      'Content-Security-Policy': 'default-src \'none\'; sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache'
    })
  })
})

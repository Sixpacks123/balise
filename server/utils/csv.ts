import { createError } from 'nuxt/server'

/** The separator of the header line: `;` when it has more of them than `,`, as in a spreadsheet saved in French. */
function delimiterOf(text: string) {
  const header = text.slice(0, text.search(/\r?\n|$/)).replace(/"[^"]*"/g, '')
  return header.split(';').length > header.split(',').length ? ';' : ','
}

/** Rows of a CSV file in UTF-8: quoted cells may hold separators, line breaks and doubled quotes. */
export function parseCsv(content: string) {
  const text = content.startsWith('\uFEFF') ? content.slice(1) : content
  const delimiter = delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let quoteRow = 0
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
    } else if (char === '"' && cell === '') {
      quoted = true
      quoteRow = rows.length + 1
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') {
        i++
      }
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  if (quoted) {
    throw createError({ status: 400, message: `Unclosed quote in the CSV file, row ${quoteRow}` })
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return { rows, delimiter }
}

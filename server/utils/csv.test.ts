import { describe, expect, it } from 'vitest'
import { parseCsv } from './csv'

describe('parseCsv', () => {
  it('reads rows separated by commas', () => {
    expect(parseCsv('Title,Status\nLogin,Done\nKanban,Todo\n')).toEqual({ delimiter: ',', rows: [['Title', 'Status'], ['Login', 'Done'], ['Kanban', 'Todo']] })
  })

  it('reads quoted cells with separators, line breaks and doubled quotes', () => {
    expect(parseCsv('Title,Description\r\n"Fix, then ship","Line 1\r\nSay ""hi"""\r\n').rows).toEqual([
      ['Title', 'Description'],
      ['Fix, then ship', 'Line 1\r\nSay "hi"']
    ])
  })

  it('uses semicolons when the header has more of them, and drops the BOM', () => {
    expect(parseCsv('﻿Titre;Labels\nConnexion;"bug, front"')).toEqual({ delimiter: ';', rows: [['Titre', 'Labels'], ['Connexion', 'bug, front']] })
  })

  it('keeps empty cells and empty lines', () => {
    expect(parseCsv('a,b\n,\n\nc,').rows).toEqual([['a', 'b'], ['', ''], [''], ['c', '']])
  })

  it('rejects an unclosed quote with its row', () => {
    expect(() => parseCsv('Title\nOk\n"Never closed\nrest')).toThrow('Unclosed quote in the CSV file, row 3')
  })
})

import { describe, expect, it } from 'vitest'
import { splitMermaid } from './markdown'

describe('splitMermaid', () => {
  it('keeps markdown without diagram as one part', () => {
    expect(splitMermaid('# Title\n\nSome **text**')).toEqual([
      { kind: 'markdown', text: '# Title\n\nSome **text**' }
    ])
  })

  it('extracts mermaid blocks between markdown parts', () => {
    const markdown = 'Before\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nAfter'
    expect(splitMermaid(markdown)).toEqual([
      { kind: 'markdown', text: 'Before\n' },
      { kind: 'mermaid', text: 'graph TD\n  A --> B' },
      { kind: 'markdown', text: '\nAfter' }
    ])
  })

  it('accepts tildes, longer fences and an uppercase language', () => {
    expect(splitMermaid('~~~~ Mermaid\nsequenceDiagram\n~~~~')).toEqual([
      { kind: 'mermaid', text: 'sequenceDiagram' }
    ])
  })

  it('leaves other code blocks untouched, even when they contain a mermaid fence', () => {
    const markdown = '````md\n```mermaid\ngraph TD\n```\n````'
    expect(splitMermaid(markdown)).toEqual([{ kind: 'markdown', text: markdown }])
  })

  it('only closes a fence with the same marker', () => {
    expect(splitMermaid('```mermaid\ngraph TD\n~~~\n```')).toEqual([
      { kind: 'mermaid', text: 'graph TD\n~~~' }
    ])
  })

  it('renders an unclosed mermaid block until the end', () => {
    expect(splitMermaid('Text\n```mermaid\ngraph TD')).toEqual([
      { kind: 'markdown', text: 'Text' },
      { kind: 'mermaid', text: 'graph TD' }
    ])
  })
})

export type MarkdownPart = { kind: 'markdown' | 'mermaid', text: string }

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/

export function splitMermaid(markdown: string): MarkdownPart[] {
  const parts: MarkdownPart[] = []
  let text: string[] = []
  let fence: { marker: string, mermaid: boolean, lines: string[] } | undefined

  const flush = () => {
    const value = text.join('\n')
    if (value.trim()) parts.push({ kind: 'markdown', text: value })
    text = []
  }

  for (const line of markdown.split('\n')) {
    if (!fence) {
      const open = line.match(FENCE)
      if (open) {
        fence = { marker: open[1]!, mermaid: open[2]!.toLowerCase() === 'mermaid', lines: [] }
        if (fence.mermaid) flush()
        else text.push(line)
      } else {
        text.push(line)
      }
      continue
    }

    const close = line.trim()
    const closes = close.startsWith(fence.marker) && close === fence.marker[0]!.repeat(close.length)
    if (closes && fence.mermaid) {
      parts.push({ kind: 'mermaid', text: fence.lines.join('\n') })
    } else if (!fence.mermaid) {
      text.push(line)
    } else {
      fence.lines.push(line)
    }
    if (closes) fence = undefined
  }

  if (fence?.mermaid) parts.push({ kind: 'mermaid', text: fence.lines.join('\n') })
  else flush()
  return parts
}

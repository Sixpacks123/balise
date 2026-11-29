import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildOpenApi } from './openapi'

function routeFiles() {
  return readdirSync('server/api/v1', { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.ts') && !['openapi.json.get.ts', 'docs.get.ts'].includes(file))
    .map((file) => {
      const [, path, method] = /^(.*?)\.(get|post|put|patch|delete)\.ts$/.exec(file)!
      const route = `/${path}`.replace(/\/index$/, '').replace(/\[(\w+)\]/g, '{$1}')
      return `${method} ${route}`
    })
    .sort()
}

describe('openapi', () => {
  it('documents every route of server/api/v1 and nothing else', () => {
    const spec = buildOpenApi()
    const documented = Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map(method => `${method} ${path}`)).sort()

    expect(documented).toEqual(routeFiles())
  })

  it('documents the headers of the task search', () => {
    const search = buildOpenApi().paths['/tasks']!.get as { responses: { 200: { headers: Record<string, unknown> } } }

    expect(Object.keys(search.responses[200].headers)).toEqual(['X-Next-Cursor', 'X-Read-At', 'X-Deleted-Tasks', 'X-Deleted-Tasks-Truncated'])
  })
})

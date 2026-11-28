import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { docsPage } from './docs'

describe('docs', () => {
  it('loads the spec of the public API with Swagger UI served by Balise itself', () => {
    expect(docsPage).toContain(`url: '/api/v1/openapi.json'`)
    for (const [, asset] of docsPage.matchAll(/(?:href|src)="\/swagger-ui\/([^"]+)"/g)) {
      expect(existsSync(`node_modules/swagger-ui-dist/${asset}`)).toBe(true)
    }
    expect(docsPage).not.toMatch(/https?:\/\//)
  })
})

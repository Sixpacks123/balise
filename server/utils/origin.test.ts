import { describe, expect, it } from 'vitest'
import { appOrigins, isAllowedOrigin } from './origin'

const allowed = appOrigins('http://10.0.0.5:3000/api/tasks', 'https://balise.example.com')

describe('isAllowedOrigin', () => {
  it('accepts the request origin and the configured app origin', () => {
    expect(isAllowedOrigin(new Headers({ origin: 'http://10.0.0.5:3000' }), allowed)).toBe(true)
    expect(isAllowedOrigin(new Headers({ origin: 'https://balise.example.com' }), allowed)).toBe(true)
  })

  it('rejects another origin', () => {
    expect(isAllowedOrigin(new Headers({ origin: 'https://evil.example' }), allowed)).toBe(false)
    expect(isAllowedOrigin(new Headers({ origin: 'null' }), allowed)).toBe(false)
  })

  it('accepts a request without Origin unless the browser marks it cross-site', () => {
    expect(isAllowedOrigin(new Headers(), allowed)).toBe(true)
    expect(isAllowedOrigin(new Headers({ 'sec-fetch-site': 'same-origin' }), allowed)).toBe(true)
    expect(isAllowedOrigin(new Headers({ 'sec-fetch-site': 'cross-site' }), allowed)).toBe(false)
  })

  it('ignores an empty app URL', () => {
    expect(appOrigins('http://localhost:3000/x', '')).toEqual(['http://localhost:3000'])
  })
})

import { createHmac } from 'node:crypto'
import { lookup, type LookupAddress } from 'node:dns'
import { lookup as lookupAsync } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { createError } from 'nuxt/server'

const blocked = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6')
}

/** Private, loopback, link-local (cloud metadata) and reserved addresses. */
export function isBlockedAddress(address: string) {
  return blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')
}

function hostOf(url: string) {
  return new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase()
}

/** Refuses a URL whose host resolves to a blocked address, unless the host is in the allowlist. */
export async function assertDeliverable(url: string, allowedHosts: string[]) {
  const host = hostOf(url)
  if (allowedHosts.includes(host)) {
    return
  }
  const addresses = isIP(host) ? [host] : await lookupAsync(host, { all: true }).then(found => found.map(a => a.address), () => null)
  if (!addresses) {
    throw createError({ status: 400, message: `Cannot resolve ${host}` })
  }
  if (addresses.some(isBlockedAddress)) {
    throw createError({ status: 400, message: 'The webhook URL points to a private or reserved address' })
  }
}

/** DNS lookup refusing blocked addresses, so the address checked is the one connected to. */
function guardedLookup(allowedHosts: string[]): LookupFunction {
  return (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
      if (error) {
        return callback(error, '', 4)
      }
      if (!allowedHosts.includes(hostname.toLowerCase()) && addresses.some(a => isBlockedAddress(a.address))) {
        return callback(new Error('Address not allowed'), '', 4)
      }
      if (options.all) {
        return (callback as unknown as (error: null, addresses: LookupAddress[]) => void)(null, addresses)
      }
      callback(null, addresses[0]!.address, addresses[0]!.family)
    })
  }
}

/** Signs `timestamp.body`, so that a captured request cannot be replayed later. */
export function signPayload(secret: string, timestamp: number, body: string) {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
}

export type PostResult = { status: number | null, durationMs: number, error: string | null }

export const TIMEOUT_MS = 10_000

/** POSTs without following redirects, within TIMEOUT_MS in all. Only the status is read. Never throws: the failure is in `error`. */
export function postJson(url: string, body: string, headers: Record<string, string>, allowedHosts: string[]): Promise<PostResult> {
  const started = Date.now()
  const done = (status: number | null, error: string | null) => ({ status, durationMs: Date.now() - started, error })
  const host = hostOf(url)
  if (isIP(host) && isBlockedAddress(host) && !allowedHosts.includes(host)) {
    return Promise.resolve(done(null, 'Address not allowed'))
  }
  return new Promise((resolve) => {
    const request = (url.startsWith('https:') ? httpsRequest : httpRequest)(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), 'user-agent': 'Balise-Webhook', ...headers },
      lookup: guardedLookup(allowedHosts),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    }, (response) => {
      const status = response.statusCode ?? null
      response.destroy()
      resolve(done(status, status !== null && status >= 200 && status < 300 ? null : `HTTP ${status}`))
    })
    request.on('error', error => resolve(done(null, error.name === 'TimeoutError' || error.name === 'AbortError' ? `No response after ${TIMEOUT_MS / 1000}s` : error.message)))
    request.end(body)
  })
}

import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign, type ECDH } from 'node:crypto'
import { isPushServiceUrl } from '#shared/schemas/push'

export type VapidConfig = {
  /** Uncompressed P-256 public key, base64url */
  publicKey: string
  /** P-256 private key, base64url */
  privateKey: string
  /** mailto: or https: contact given to the push services */
  subject: string
}

export type PushTarget = { endpoint: string, p256dh: string, auth: string }

const RECORD_SIZE = 4096
const TTL_SECONDS = 24 * 3600
const TIMEOUT_MS = 10_000

function newKeyPair() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return ecdh
}

function hkdf(ikm: Buffer, salt: Buffer, info: string | Buffer, length: number) {
  return Buffer.from(hkdfSync('sha256', ikm, salt, info, length))
}

/** Message encryption of RFC 8291: a single aes128gcm record (RFC 8188) keyed for the browser. */
export function encryptPayload(target: Pick<PushTarget, 'p256dh' | 'auth'>, payload: string, sender: ECDH = newKeyPair(), salt = randomBytes(16)) {
  const receiverKey = Buffer.from(target.p256dh, 'base64url')
  const senderKey = sender.getPublicKey()
  const ikm = hkdf(sender.computeSecret(receiverKey), Buffer.from(target.auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), receiverKey, senderKey]), 32)
  const cipher = createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12))
  const header = Buffer.alloc(21)
  salt.copy(header)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header[20] = senderKey.length
  return Buffer.concat([header, senderKey, cipher.update(payload), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])
}

/** VAPID (RFC 8292): a JWT signed with ES256 for the origin of the push service. */
export function vapidAuthorization(endpoint: string, vapid: VapidConfig, now = Date.now()) {
  const publicKey = Buffer.from(vapid.publicKey, 'base64url')
  const key = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: vapid.privateKey, x: publicKey.subarray(1, 33).toString('base64url'), y: publicKey.subarray(33).toString('base64url') },
    format: 'jwk'
  })
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })}`
  const signature = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')
  return `vapid t=${unsigned}.${signature}, k=${vapid.publicKey}`
}

/** Returns the status of the push service, null when it could not be reached. Only known push services are called, without following redirects. */
export async function sendPush(target: PushTarget, payload: object, vapid: VapidConfig, fetcher: typeof fetch = fetch) {
  if (!isPushServiceUrl(target.endpoint)) {
    return null
  }
  try {
    const response = await fetcher(target.endpoint, {
      method: 'POST',
      headers: {
        'authorization': vapidAuthorization(target.endpoint, vapid),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        'ttl': String(TTL_SECONDS)
      },
      body: encryptPayload(target, JSON.stringify(payload)),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    return response.status
  } catch {
    return null
  }
}

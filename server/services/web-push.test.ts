import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { encryptPayload, sendPush, vapidAuthorization } from './web-push'

function keyPair() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return { publicKey: ecdh.getPublicKey('base64url'), privateKey: ecdh.getPrivateKey('base64url') }
}

const vapid = { ...keyPair(), subject: 'mailto:admin@balise.local' }

describe('web push', () => {
  it('encrypts as in the example of RFC 8291', () => {
    const sender = createECDH('prime256v1')
    sender.setPrivateKey(Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'))
    const body = encryptPayload(
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      'When I grow up, I want to be a watermelon',
      sender,
      Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url')
    )
    expect(body.toString('base64url')).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
  })

  it('signs a VAPID token for the origin of the push service', () => {
    const header = vapidAuthorization('https://push.example.com/send/abc', vapid, Date.UTC(2026, 11, 1))
    const [, token, key] = header.match(/^vapid t=(.+), k=(.+)$/)!
    expect(key).toBe(vapid.publicKey)
    const [head, claims, signature] = token!.split('.')
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toEqual({ aud: 'https://push.example.com', exp: Date.UTC(2026, 11, 1) / 1000 + 12 * 3600, sub: 'mailto:admin@balise.local' })
    const publicKey = Buffer.from(vapid.publicKey, 'base64url')
    const jwk = { kty: 'EC', crv: 'P-256', x: publicKey.subarray(1, 33).toString('base64url'), y: publicKey.subarray(33).toString('base64url') }
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true)
  })

  it('posts a payload the browser can decrypt', async () => {
    const browser = createECDH('prime256v1')
    browser.generateKeys()
    const auth = Buffer.from('0123456789abcdef')
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 201 }))
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc'
    const status = await sendPush({ endpoint, p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') }, { title: 'BAL-1 Call the client' }, vapid, fetcher)
    expect(status).toBe(201)

    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe(endpoint)
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { 'content-encoding': 'aes128gcm', 'ttl': '86400' } })
    const body = init!.body as Buffer
    const salt = body.subarray(0, 16)
    const senderKey = body.subarray(21, 86)
    const ikm = Buffer.from(hkdfSync('sha256', browser.computeSecret(senderKey), auth, Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), senderKey]), 32))
    const decipher = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)))
    decipher.setAuthTag(body.subarray(-16))
    const plaintext = Buffer.concat([decipher.update(body.subarray(86, -16)), decipher.final()])
    expect(plaintext.at(-1)).toBe(2)
    expect(JSON.parse(plaintext.subarray(0, -1).toString())).toEqual({ title: 'BAL-1 Call the client' })
  })

  it('only calls the push services of the browsers', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 201 }))
    const target = { p256dh: keyPair().publicKey, auth: 'MDEyMzQ1Njc4OWFiY2RlZg' }
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil-fcm.googleapis.com.example.com/x', 'https://notfcm.googleapis.com/x']) {
      expect(await sendPush({ ...target, endpoint }, {}, vapid, fetcher)).toBeNull()
    }
    expect(fetcher).not.toHaveBeenCalled()
    expect(await sendPush({ ...target, endpoint: 'https://wns2-par02p.notify.windows.com/w/?token=x' }, {}, vapid, fetcher)).toBe(201)
  })

  it('returns null when the push service cannot be reached', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    expect(await sendPush({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', p256dh: keyPair().publicKey, auth: 'MDEyMzQ1Njc4OWFiY2RlZg' }, {}, vapid, fetcher)).toBeNull()
  })
})

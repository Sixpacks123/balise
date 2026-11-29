import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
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
    const received: { headers: Record<string, unknown>, body: Buffer }[] = []
    const server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        received.push({ headers: req.headers, body: Buffer.concat(chunks) })
        res.writeHead(201).end()
      })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/push`
    try {
      const status = await sendPush({ endpoint, p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') }, { title: 'BAL-1 Call the client' }, vapid)
      expect(status).toBe(201)
    } finally {
      server.close()
    }

    const { headers, body } = received[0]!
    expect(headers).toMatchObject({ 'content-encoding': 'aes128gcm', 'ttl': '86400' })
    const salt = body.subarray(0, 16)
    const senderKey = body.subarray(21, 86)
    const ikm = Buffer.from(hkdfSync('sha256', browser.computeSecret(senderKey), auth, Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), senderKey]), 32))
    const decipher = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)))
    decipher.setAuthTag(body.subarray(-16))
    const plaintext = Buffer.concat([decipher.update(body.subarray(86, -16)), decipher.final()])
    expect(plaintext.at(-1)).toBe(2)
    expect(JSON.parse(plaintext.subarray(0, -1).toString())).toEqual({ title: 'BAL-1 Call the client' })
  })

  it('returns null when the push service cannot be reached', async () => {
    expect(await sendPush({ endpoint: 'http://127.0.0.1:1/push', p256dh: keyPair().publicKey, auth: 'MDEyMzQ1Njc4OWFiY2RlZg' }, {}, vapid)).toBeNull()
  })
})

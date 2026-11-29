import { createError, getRequestURL, type RequestEvent } from 'nuxt/server'
import { createTransport, type Transporter } from 'nodemailer'

let transport: Transporter | undefined

export function appUrl(event: RequestEvent, path: string) {
  const base = useRuntimeConfig().appUrl
  if (!base && !import.meta.dev) {
    throw createError({ status: 500, message: 'NUXT_APP_URL is not configured' })
  }
  return new URL(path, base || getRequestURL(event).origin).toString()
}

/** `html`, when given, is an alternative to the text for mail clients that show it. */
export async function sendMail(message: { to: string, subject: string, text: string, html?: string }) {
  const { url, from } = useRuntimeConfig().smtp
  if (!url) {
    if (import.meta.dev) {
      console.info(`[mail] To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`)
    } else {
      console.warn('[mail] NUXT_SMTP_URL is not configured, email not sent')
    }
    return false
  }
  transport ??= createTransport(url)
  await transport.sendMail({ from, ...message })
  return true
}

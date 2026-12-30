import { db, type DbClient } from '@zpay/db'
import { env } from '../lib/env'
import { newId } from '../lib/ids'

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

export type EmailContent = { subject: string; heading: string; paragraphs: string[]; action?: { label: string; url: string }; footer?: string; brandColor?: string; brandName?: string }

/** Minimal, client-safe transactional layout (tables + inline styles). */
export const renderEmail = (content: EmailContent): { html: string; text: string } => {
  const color = content.brandColor ?? '#8544FA'
  const brand = escape(content.brandName ?? 'ZPay')
  // platform emails (no merchant brand) carry the ZPay app icon from the Zippy brand kit
  const icon = content.brandName ? '' : `<img src="${env.publicUrl}/brand/zpay-icon-192.png" width="28" height="28" alt="" style="vertical-align:middle;margin-right:8px;border:0">`
  const paragraphs = content.paragraphs.map(paragraph => `<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:#414552">${escape(paragraph)}</p>`).join('')
  const button = content.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0"><tr><td style="background:${color};border-radius:6px"><a href="${escape(content.action.url)}" style="display:inline-block;padding:11px 20px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${escape(content.action.label)}</a></td></tr></table>`
    : ''
  const html = `<!doctype html><html><body style="margin:0;background:#f6f8fa;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fa;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:10px;border:1px solid #ebeef1">
<tr><td style="padding:28px 32px 8px;font-size:15px;font-weight:700;color:${color}">${icon}${brand}</td></tr>
<tr><td style="padding:8px 32px 28px"><h1 style="margin:0 0 16px;font-size:21px;line-height:28px;color:#1a2c44">${escape(content.heading)}</h1>${paragraphs}${button}
${content.footer ? `<p style="margin:18px 0 0;font-size:12px;line-height:18px;color:#687385">${escape(content.footer)}</p>` : ''}</td></tr>
</table><p style="margin:16px 0 0;font-size:12px;color:#a3acba">Sent by ${brand} · self-hosted with ZPay</p></td></tr></table></body></html>`
  const text = [content.heading, '', ...content.paragraphs, ...(content.action ? ['', `${content.action.label}: ${content.action.url}`] : []), ...(content.footer ? ['', content.footer] : [])].join('\n')
  return { html, text }
}

export const queueEmail = async (to: string, content: EmailContent, client: DbClient = db) => {
  if (!to) return null
  const { html, text } = renderEmail(content)
  return client.outboxMessage.create({ data: { id: newId('outbox'), kind: 'email', payload: { to, subject: content.subject, html, text } } })
}

export const appUrl = (path: string) => `${env.publicUrl}${path}`

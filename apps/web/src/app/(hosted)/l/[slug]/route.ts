import { installLifecycle, openPaymentLink, ZPayError } from '@zpay/core'

export const dynamic = 'force-dynamic'
installLifecycle()

/** A payment link opens a fresh checkout session, then redirects to it. */
export const GET = async (request: Request, { params }: { params: Promise<{ slug: string }> }) => {
  const { slug } = await params
  try {
    const session = await openPaymentLink(slug)
    const url = new URL(`/c/${session.id}`, request.url)
    const prefill = new URL(request.url).searchParams.get('prefilled_email')
    if (prefill) url.searchParams.set('email', prefill)
    return Response.redirect(url, 303)
  } catch (error) {
    const message = error instanceof ZPayError ? error.message : 'This link is unavailable'
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Unavailable</title><body style="font-family:-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;color:#6a7383;text-align:center"><div><p style="font-size:18px;font-weight:600;color:#1a1a1a;margin:0 0 6px">Link unavailable</p><p style="margin:0">${message.replace(/[<>&]/g, '')}</p></div></body>`, { status: error instanceof ZPayError && error.status === 404 ? 404 : 410, headers: { 'content-type': 'text/html; charset=utf-8' } })
  }
}

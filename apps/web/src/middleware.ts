import { NextResponse, type NextRequest } from 'next/server'

/** Cheap gate: the real session check happens server-side in the dashboard layout. */
export function middleware(request: NextRequest) {
  if (!request.cookies.get('zpay_session')) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = { matcher: ['/dashboard/:path*', '/onboarding/:path*'] }

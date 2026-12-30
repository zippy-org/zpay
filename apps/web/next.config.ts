import type { NextConfig } from 'next'

const config: NextConfig = {
  output: 'standalone',
  // lets CI/production builds run next to a dev server (`NEXT_DIST_DIR=.next-build next build`)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  transpilePackages: ['@zpay/core', '@zpay/contracts'],
  // pnpm keeps the generated Prisma client (and its query engine) outside the traced graph
  outputFileTracingIncludes: { '/**': ['../../node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client/**/*'] },
  serverExternalPackages: ['@prisma/client', '@zpay/db', 'nodemailer', 'bcryptjs'],
  poweredByHeader: false,
  reactStrictMode: true,
  typedRoutes: false,
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      // the dashboard must never be framed; checkouts may be embedded by zpay.js
      { source: '/dashboard/:path*', headers: [{ key: 'X-Frame-Options', value: 'DENY' }] },
      { source: '/admin/:path*', headers: [{ key: 'X-Frame-Options', value: 'DENY' }] },
    ]
  },
}

export default config

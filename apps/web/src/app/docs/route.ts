import { ApiReference } from '@scalar/nextjs-api-reference'

export const GET = ApiReference({
  url: '/api/openapi.json',
  pageTitle: 'ZPay API reference',
  theme: 'default',
  hideClientButton: false,
  customCss: ':root { --scalar-color-accent: #8544FA; }',
})

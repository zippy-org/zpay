import { randomBytes } from 'node:crypto'

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** Uniform base62 string from a CSPRNG (rejection sampling, no modulo bias). */
export const randomBase62 = (length: number): string => {
  let out = ''
  while (out.length < length) {
    const bytes = randomBytes(length * 2)
    for (const byte of bytes) {
      if (byte < 248) out += ALPHABET[byte % 62]
      if (out.length === length) break
    }
  }
  return out
}

export const ID_PREFIXES = {
  user: 'usr',
  store: 'acct',
  membership: 'mem',
  wallet: 'wal',
  address: 'addr',
  token: 'tok',
  product: 'prod',
  price: 'price',
  coupon: 'coup',
  promotionCode: 'promo',
  paymentLink: 'plink',
  customer: 'cus',
  balanceTransaction: 'cbtxn',
  balance: 'cbal',
  checkoutSession: 'cs',
  invoice: 'inv',
  paymentOption: 'quote',
  payment: 'pay',
  subscription: 'sub',
  refund: 're',
  payout: 'po',
  sweep: 'swp',
  theme: 'thm',
  apiKey: 'key',
  idempotency: 'idem',
  requestLog: 'req',
  event: 'evt',
  webhookEndpoint: 'we',
  webhookDelivery: 'whd',
  channel: 'nch',
  notification: 'ntf',
  outbox: 'obx',
  audit: 'aud',
  loginAttempt: 'la',
} as const

export type IdKind = keyof typeof ID_PREFIXES

export const newId = (kind: IdKind): string => `${ID_PREFIXES[kind]}_${randomBase62(24)}`

/** High-entropy bearer token (sessions, claim links, portal links). */
export const newToken = (bytes = 32): string => randomBytes(bytes).toString('base64url')

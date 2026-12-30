import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

let cachedKey: Buffer | null = null

/** ZPAY_MASTER_KEY: 32 bytes as hex (64 chars) or base64. */
const masterKey = (): Buffer => {
  if (cachedKey) return cachedKey
  const raw = process.env.ZPAY_MASTER_KEY ?? ''
  let key: Buffer | null = null
  if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, 'hex')
  else if (raw.length >= 43) {
    const decoded = Buffer.from(raw, 'base64')
    if (decoded.length === 32) key = decoded
  }
  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('ZPAY_MASTER_KEY must be 32 bytes (hex or base64). Generate one with `openssl rand -hex 32`.')
    }
    // Development fallback: deterministic, clearly not secret.
    key = createHash('sha256').update('zpay-insecure-development-key').digest()
  }
  cachedKey = key
  return key
}

const PREFIX = 'enc:v1:'

/** AES-256-GCM. Output: enc:v1:<iv>.<tag>.<ciphertext> (base64url). */
export const encrypt = (plaintext: string): string => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv)
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${body.toString('base64url')}`
}

export const decrypt = (value: string): string => {
  if (!value.startsWith(PREFIX)) return value
  const [ivB64, tagB64, bodyB64] = value.slice(PREFIX.length).split('.')
  if (!ivB64 || !tagB64 || bodyB64 === undefined) throw new Error('Malformed encrypted value')
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(ivB64, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(bodyB64, 'base64url')), decipher.final()]).toString('utf8')
}

export const isEncrypted = (value: string): boolean => value.startsWith(PREFIX)

export const sha256Hex = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

export const hmacSha256Hex = (secret: string, message: string): string =>
  createHmac('sha256', secret).update(message).digest('hex')

export const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Test hook: forget the cached key after changing ZPAY_MASTER_KEY. */
export const resetMasterKeyCache = () => {
  cachedKey = null
}

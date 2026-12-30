import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { UPLOAD_DIR } from '@/server/uploads'

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

export const GET = async (_request: Request, { params }: { params: Promise<{ name: string }> }) => {
  const { name } = await params
  if (!/^[A-Za-z0-9]{20}\.(png|jpg|gif|webp)$/.test(name)) return new Response('Not found', { status: 404 })
  try {
    const data = await readFile(join(UPLOAD_DIR, name))
    return new Response(data, { headers: { 'content-type': TYPES[name.split('.').pop()!]!, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}

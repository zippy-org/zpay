import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBase62 } from '@zpay/core'
import { readSession } from '@/server/session'
import { UPLOAD_DIR } from '@/server/uploads'

export const dynamic = 'force-dynamic'

const MAX_BYTES = 2 * 1024 * 1024

/** Magic-byte sniffing: never trust the declared content type (no SVG: script risk). */
const sniff = (bytes: Uint8Array): string | null => {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'webp'
  return null
}

export const POST = async (request: Request) => {
  if (!(await readSession())) return Response.json({ error: 'Sign in to upload' }, { status: 401 })
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) return Response.json({ error: 'Attach an image' }, { status: 400 })
  if (file.size > MAX_BYTES) return Response.json({ error: 'Images must be smaller than 2 MB' }, { status: 400 })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const extension = sniff(bytes)
  if (!extension) return Response.json({ error: 'Use a PNG, JPG, GIF or WebP image' }, { status: 400 })
  await mkdir(UPLOAD_DIR, { recursive: true })
  const name = `${randomBase62(20)}.${extension}`
  await writeFile(join(UPLOAD_DIR, name), bytes)
  return Response.json({ url: `/api/files/${name}` })
}

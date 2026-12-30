import { join } from 'node:path'

/** Uploaded images (logos, product pictures). Mounted as a volume in Docker (ZPAY_DATA_DIR=/data). */
export const UPLOAD_DIR = join(process.env.ZPAY_DATA_DIR ?? join(process.cwd(), 'data'), 'uploads')

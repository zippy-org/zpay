import { db } from '@zpay/db'
import { getServerSetting } from '@zpay/core'

export const dynamic = 'force-dynamic'

/** Liveness + readiness: database reachable, worker heartbeat age. */
export const GET = async () => {
  try {
    await db.$queryRaw`SELECT 1`
    const heartbeat = await getServerSetting<{ at: string }>('worker.heartbeat')
    const workerAge = heartbeat ? Math.round((Date.now() - new Date(heartbeat.at).getTime()) / 1000) : null
    return Response.json({ status: 'ok', database: 'ok', worker: workerAge === null ? 'unknown' : workerAge < 120 ? 'ok' : 'stale', workerHeartbeatAgeSeconds: workerAge })
  } catch (error) {
    return Response.json({ status: 'error', error: (error as Error).message }, { status: 503 })
  }
}

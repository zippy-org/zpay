import { buildOpenApi } from '@/server/rest/openapi'

export const dynamic = 'force-dynamic'

export const GET = () => Response.json(buildOpenApi(), { headers: { 'access-control-allow-origin': '*' } })

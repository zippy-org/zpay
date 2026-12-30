import { handleApiRequest } from '@/server/rest/handler'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ path: string[] }> }

const handle = async (request: Request, { params }: Params) => handleApiRequest(request, (await params).path)

export { handle as DELETE, handle as GET, handle as OPTIONS, handle as POST }

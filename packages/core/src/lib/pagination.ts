export type PageParams = { limit?: number; startingAfter?: string | null }
export type Page<T> = { data: T[]; hasMore: boolean; nextCursor: string | null }

/** Cursor pagination on (createdAt desc, id desc). `fetch` must honour take/cursor/skip. */
export const paginate = async <T extends { id: string }>(params: PageParams, fetch: (args: { take: number; cursor?: { id: string }; skip?: number }) => Promise<T[]>): Promise<Page<T>> => {
  const take = Math.min(Math.max(params.limit ?? 25, 1), 100)
  const rows = await fetch({ take: take + 1, ...(params.startingAfter ? { cursor: { id: params.startingAfter }, skip: 1 } : {}) })
  const data = rows.slice(0, take)
  return { data, hasMore: rows.length > take, nextCursor: rows.length > take ? (data[data.length - 1]?.id ?? null) : null }
}

export const ORDER_NEWEST = [{ createdAt: 'desc' as const }, { id: 'desc' as const }]

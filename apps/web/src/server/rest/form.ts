/**
 * Stripe-style form bodies: `line_items[0][price_data][currency]=usd&metadata[order]=42`.
 * Integer-looking values become numbers and true/false booleans, except money fields,
 * which the API keeps as decimal strings, and metadata values.
 */
const MONEY_KEYS = new Set(['unit_amount', 'amount', 'amount_off', 'minimum_amount', 'minimum', 'maximum', 'preset'])

const coerce = (path: string[], value: string): unknown => {
  const key = path[path.length - 1]!
  // free-form maps keep their raw string values
  if (path[0] === 'metadata' || path.includes('custom_fields')) return value
  if (value === 'true') return true
  if (value === 'false') return false
  if (!MONEY_KEYS.has(key) && /^-?\d{1,15}$/.test(value)) return Number(value)
  return value
}

export const parseFormBody = (raw: string): Record<string, unknown> => {
  const root: Record<string, unknown> = {}
  for (const [fullKey, value] of new URLSearchParams(raw)) {
    const path = fullKey.replace(/\]/g, '').split('[')
    let node: Record<string, unknown> | unknown[] = root
    path.forEach((segment, index) => {
      const last = index === path.length - 1
      const key = segment === '' && Array.isArray(node) ? node.length : segment
      if (last) {
        ;(node as Record<string, unknown>)[key as string] = coerce(path, value)
        return
      }
      const nextIsArray = path[index + 1] === '' || /^\d+$/.test(path[index + 1]!)
      const existing = (node as Record<string, unknown>)[key as string]
      const child = existing ?? (nextIsArray ? [] : {})
      ;(node as Record<string, unknown>)[key as string] = child
      node = child as Record<string, unknown>
    })
  }
  return root
}

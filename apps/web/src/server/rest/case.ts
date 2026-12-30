/** snake_case ⇄ camelCase for the public API (Stripe-style payloads, camelCase core). */
const toCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase())

/** Deep-converts object keys, leaving `metadata` maps untouched. */
export const camelize = (value: unknown, parentKey = ''): unknown => {
  if (Array.isArray(value)) return value.map(entry => camelize(entry, parentKey))
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (parentKey === 'metadata' || parentKey === 'customFields' || parentKey === 'quantities') return value
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, inner]) => [toCamel(key), camelize(inner, toCamel(key))]))
  }
  return value
}

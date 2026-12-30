export type ZPayErrorType =
  | 'invalid_request_error'
  | 'authentication_error'
  | 'permission_error'
  | 'not_found_error'
  | 'idempotency_error'
  | 'rate_limit_error'
  | 'conflict_error'
  | 'api_error'

const STATUS: Record<ZPayErrorType, number> = {
  invalid_request_error: 400,
  authentication_error: 401,
  permission_error: 403,
  not_found_error: 404,
  idempotency_error: 409,
  conflict_error: 409,
  rate_limit_error: 429,
  api_error: 500,
}

/** Typed domain error, rendered by the API as `{ error: { type, code, message, param } }`. */
export class ZPayError extends Error {
  readonly type: ZPayErrorType
  readonly code: string
  readonly param?: string
  readonly status: number

  constructor(type: ZPayErrorType, code: string, message: string, param?: string) {
    super(message)
    this.name = 'ZPayError'
    this.type = type
    this.code = code
    this.param = param
    this.status = STATUS[type]
  }

  toJSON() {
    return { type: this.type, code: this.code, message: this.message, ...(this.param ? { param: this.param } : {}) }
  }
}

export const invalid = (code: string, message: string, param?: string) =>
  new ZPayError('invalid_request_error', code, message, param)
export const notFound = (object: string, id?: string) =>
  new ZPayError('not_found_error', 'resource_missing', `No such ${object}${id ? `: '${id}'` : ''}`, id ? 'id' : undefined)
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new ZPayError('permission_error', 'forbidden', message)
export const unauthenticated = (message = 'Invalid credentials') =>
  new ZPayError('authentication_error', 'unauthenticated', message)
export const conflict = (code: string, message: string) => new ZPayError('conflict_error', code, message)

export const assert = (condition: unknown, error: ZPayError): asserts condition => {
  if (!condition) throw error
}

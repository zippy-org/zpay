import superjson from 'superjson'
import { Decimal } from '@zpay/core'
import { Prisma } from '@zpay/db'

superjson.registerCustom<Decimal, string>({ isApplicable: (value): value is Decimal => Decimal.isDecimal(value), serialize: value => value.toString(), deserialize: value => new Decimal(value) }, 'decimal.js')
superjson.registerCustom<Prisma.Decimal, string>(
  { isApplicable: (value): value is Prisma.Decimal => Prisma.Decimal.isDecimal(value), serialize: value => value.toString(), deserialize: value => new Prisma.Decimal(value) },
  'prisma.decimal',
)

export { superjson }

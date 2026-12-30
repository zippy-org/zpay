const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

const polymod = (values: number[]): bigint => {
  const GENERATORS = [0x98f2bc8e61n, 0x79b76d99e2n, 0xf33e5fb3c4n, 0xae2eabe2a8n, 0x1e4f43e470n]
  let checksum = 1n
  for (const value of values) {
    const top = checksum >> 35n
    checksum = ((checksum & 0x07ffffffffn) << 5n) ^ BigInt(value)
    GENERATORS.forEach((generator, index) => {
      if ((top >> BigInt(index)) & 1n) checksum ^= generator
    })
  }
  return checksum ^ 1n
}

const convertBits = (data: Uint8Array, from: number, to: number): number[] => {
  let accumulator = 0
  let bits = 0
  const out: number[] = []
  const maxValue = (1 << to) - 1
  for (const value of data) {
    accumulator = (accumulator << from) | value
    bits += from
    while (bits >= to) {
      bits -= to
      out.push((accumulator >> bits) & maxValue)
    }
  }
  if (bits > 0) out.push((accumulator << (to - bits)) & maxValue)
  return out
}

/** CashAddr (BCH) encoding of a 20-byte hash. type 0 = P2PKH, 1 = P2SH. */
export const encodeCashAddr = (prefix: string, type: 0 | 1, hash: Uint8Array): string => {
  if (hash.length !== 20) throw new Error('CashAddr only supports 160-bit hashes here')
  const versionByte = type << 3
  const payload = convertBits(Uint8Array.from([versionByte, ...hash]), 8, 5)
  const prefixData = [...prefix].map(char => char.charCodeAt(0) & 31)
  const checksum = polymod([...prefixData, 0, ...payload, 0, 0, 0, 0, 0, 0, 0, 0])
  const checksumDigits: number[] = []
  for (let index = 0; index < 8; index++) checksumDigits.push(Number((checksum >> BigInt(5 * (7 - index))) & 31n))
  return `${prefix}:${[...payload, ...checksumDigits].map(digit => CHARSET[digit]).join('')}`
}

export const isValidCashAddr = (address: string, prefix: string): boolean => {
  const [given, body] = address.includes(':') ? address.toLowerCase().split(':') : [prefix, address.toLowerCase()]
  if (given !== prefix || !body || !/^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]+$/.test(body)) return false
  const values = [...body].map(char => CHARSET.indexOf(char))
  const prefixData = [...prefix].map(char => char.charCodeAt(0) & 31)
  return polymod([...prefixData, 0, ...values]) === 0n
}

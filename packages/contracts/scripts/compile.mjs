// Compiles src/ZPaySweeper.sol with pinned settings so the bytecode — and thus the
// CREATE2 factory address — is identical for every ZPay installation.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import solc from 'solc'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'src/ZPaySweeper.sol'), 'utf8')
const input = {
  language: 'Solidity',
  sources: { 'ZPaySweeper.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 10_000 },
    evmVersion: 'paris',
    metadata: { bytecodeHash: 'none' },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
}
const output = JSON.parse(solc.compile(JSON.stringify(input)))
const errors = (output.errors ?? []).filter(error => error.severity === 'error')
if (errors.length) {
  console.error(errors.map(error => error.formattedMessage).join('\n'))
  process.exit(1)
}
const pick = name => {
  const contract = output.contracts['ZPaySweeper.sol'][name]
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}`, deployedBytecode: `0x${contract.evm.deployedBytecode.object}` }
}
const artifacts = {
  compiler: `solc ${solc.version()}`,
  ZPaySweeper: pick('ZPaySweeper'),
  ZPayDepositWallet: pick('ZPayDepositWallet'),
  ZPayTestToken: pick('ZPayTestToken'),
}
writeFileSync(join(root, 'artifacts/contracts.json'), `${JSON.stringify(artifacts, null, 2)}\n`)
console.log(`Compiled with ${artifacts.compiler}`)

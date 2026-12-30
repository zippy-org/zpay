import { concat, encodeAbiParameters, getContractAddress, keccak256, toHex, type Address, type Hex } from 'viem'
import artifacts from './artifacts/contracts.json' with { type: 'json' }

export const ZPaySweeperArtifact = artifacts.ZPaySweeper as { abi: readonly unknown[]; bytecode: Hex; deployedBytecode: Hex }
export const ZPayDepositWalletArtifact = artifacts.ZPayDepositWallet as { abi: readonly unknown[]; bytecode: Hex }
export const ZPayTestTokenArtifact = artifacts.ZPayTestToken as { abi: readonly unknown[]; bytecode: Hex }

/** Arachnid's deterministic deployment proxy, present on every major EVM chain. */
export const DETERMINISTIC_DEPLOYER: Address = '0x4e59b44847b379578588920cA78FbF26c0B4956C'
export const FACTORY_SALT: Hex = keccak256(toHex('zpay.sweeper.v1'))

/** Same address on every chain where the factory was deployed through the proxy. */
export const predictFactoryAddress = (): Address =>
  getContractAddress({ opcode: 'CREATE2', from: DETERMINISTIC_DEPLOYER, salt: FACTORY_SALT, bytecode: ZPaySweeperArtifact.bytecode })

/** The factory deploys its implementation with CREATE at nonce 1. */
export const predictImplementationAddress = (factory: Address): Address =>
  getContractAddress({ opcode: 'CREATE', from: factory, nonce: 1n })

const proxyCode = (implementation: Address): Hex =>
  concat(['0x3d602d80600a3d3981f3363d3d373d3d3d363d73', implementation, '0x5af43d82803e903d91602b57fd5bf3'])

export const walletSalt = (collector: Address, salt: Hex): Hex =>
  keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [collector, salt]))

/** Per-payment salt derived from a stable identifier (the derived-address id). */
export const paymentSalt = (id: string): Hex => keccak256(toHex(`zpay:${id}`))

/** Counterfactual deposit address — matches ZPaySweeper.predict(collector, salt). */
export const predictDepositAddress = (factory: Address, collector: Address, salt: Hex): Address =>
  getContractAddress({
    opcode: 'CREATE2',
    from: factory,
    salt: walletSalt(collector, salt),
    bytecodeHash: keccak256(proxyCode(predictImplementationAddress(factory))),
  })

/** Calldata for the deterministic deployer: salt ++ initcode. */
export const factoryDeploymentData = (): Hex => concat([FACTORY_SALT, ZPaySweeperArtifact.bytecode])

export const sweeperAbi = [
  {
    type: 'function',
    name: 'sweep',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'collector', type: 'address' },
      { name: 'salt', type: 'bytes32' },
      { name: 'tokens', type: 'address[]' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'sweepMany',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'collector', type: 'address' },
      { name: 'salts', type: 'bytes32[]' },
      { name: 'tokens', type: 'address[]' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'predict',
    stateMutability: 'view',
    inputs: [
      { name: 'collector', type: 'address' },
      { name: 'salt', type: 'bytes32' },
    ],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'implementation',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const

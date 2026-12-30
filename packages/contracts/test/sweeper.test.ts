import { createPublicClient, createWalletClient, http, parseEther, type Address } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { foundry } from 'viem/chains'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  DETERMINISTIC_DEPLOYER,
  ZPayTestTokenArtifact,
  factoryDeploymentData,
  paymentSalt,
  predictDepositAddress,
  predictFactoryAddress,
  predictImplementationAddress,
  sweeperAbi,
} from '../index'

const RPC = process.env.ANVIL_URL ?? 'http://127.0.0.1:8545'
// anvil default accounts #0 (relayer/gas) and #1 (customer)
const relayer = privateKeyToAccount('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const customer = privateKeyToAccount('0x59c47d2f1a5b0b5d4ab0b4f3f0d5e4b9b0f2c1b3f2f6f5c2b1c0b9a8f7e6d5c4')
const collector: Address = '0x000000000000000000000000000000000000c0DE'

const publicClient = createPublicClient({ chain: foundry, transport: http(RPC) })
const relayerWallet = createWalletClient({ chain: foundry, transport: http(RPC), account: relayer })

const erc20 = ZPayTestTokenArtifact.abi as never

let available = true
let factory: Address
let token: Address

beforeAll(async () => {
  try {
    await publicClient.getChainId()
  } catch {
    available = false
    return
  }
  // fund the random "customer" key
  await relayerWallet.sendTransaction({ to: customer.address, value: parseEther('10') }).then(hash => publicClient.waitForTransactionReceipt({ hash }))

  factory = predictFactoryAddress()
  if (!(await publicClient.getCode({ address: factory }))) {
    const hash = await relayerWallet.sendTransaction({ to: DETERMINISTIC_DEPLOYER, data: factoryDeploymentData() })
    await publicClient.waitForTransactionReceipt({ hash })
  }
  const deployHash = await relayerWallet.deployContract({ abi: erc20, bytecode: ZPayTestTokenArtifact.bytecode })
  token = (await publicClient.waitForTransactionReceipt({ hash: deployHash })).contractAddress!
})

describe('ZPaySweeper (anvil)', () => {
  it('deploys at the deterministic address', async ({ skip }) => {
    if (!available) skip()
    expect(await publicClient.getCode({ address: factory })).toBeTruthy()
    const implementation = await publicClient.readContract({ address: factory, abi: sweeperAbi, functionName: 'implementation' })
    expect(implementation).toBe(predictImplementationAddress(factory))
  })

  it('predicts deposit addresses identically off-chain and on-chain', async ({ skip }) => {
    if (!available) skip()
    const salt = paymentSalt('addr_test_1')
    const onchain = await publicClient.readContract({ address: factory, abi: sweeperAbi, functionName: 'predict', args: [collector, salt] })
    expect(onchain).toBe(predictDepositAddress(factory, collector, salt))
  })

  it('sweeps tokens and native coin to the collector, permissionlessly', async ({ skip }) => {
    if (!available) skip()
    const salt = paymentSalt(`addr_${Date.now()}`)
    const deposit = predictDepositAddress(factory, collector, salt)
    const customerWallet = createWalletClient({ chain: foundry, transport: http(RPC), account: customer })

    // customer pays 25 TUSD + 0.5 ETH to a not-yet-deployed address
    await relayerWallet.writeContract({ address: token, abi: erc20, functionName: 'mint', args: [customer.address, 25_000_000n] }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    await customerWallet.writeContract({ address: token, abi: erc20, functionName: 'transfer', args: [deposit, 25_000_000n] }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    await customerWallet.sendTransaction({ to: deposit, value: parseEther('0.5') }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    expect(await publicClient.getCode({ address: deposit })).toBeUndefined()

    const collectorBefore = await publicClient.getBalance({ address: collector })
    // anyone (here: the customer!) can trigger the sweep — funds still go to the collector
    const hash = await customerWallet.writeContract({ address: factory, abi: sweeperAbi, functionName: 'sweep', args: [collector, salt, [token]] })
    const receipt = await publicClient.waitForTransactionReceipt({ hash })
    expect(receipt.status).toBe('success')

    expect(await publicClient.readContract({ address: token, abi: erc20, functionName: 'balanceOf', args: [collector] })).toBeGreaterThanOrEqual(25_000_000n)
    expect(await publicClient.readContract({ address: token, abi: erc20, functionName: 'balanceOf', args: [deposit] })).toBe(0n)
    expect((await publicClient.getBalance({ address: collector })) - collectorBefore).toBe(parseEther('0.5'))
    expect(await publicClient.getBalance({ address: deposit })).toBe(0n)

    // second sweep on an already-deployed wallet still works (late payment)
    await customerWallet.sendTransaction({ to: deposit, value: parseEther('0.1') }).then(h => publicClient.waitForTransactionReceipt({ hash: h }))
    await relayerWallet.writeContract({ address: factory, abi: sweeperAbi, functionName: 'sweep', args: [collector, salt, []] }).then(h => publicClient.waitForTransactionReceipt({ hash: h }))
    expect(await publicClient.getBalance({ address: deposit })).toBe(0n)
  })
})

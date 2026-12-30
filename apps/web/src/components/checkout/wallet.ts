'use client'

import { encodeFunctionData, erc20Abi, type Address } from 'viem'
import type { PaymentOption, PublicAsset } from './model'

type Eip1193 = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> }

export const injectedEthereum = (): Eip1193 | null => (typeof window !== 'undefined' ? ((window as unknown as { ethereum?: Eip1193 }).ethereum ?? null) : null)

export type InjectedTransfer = { evmChainId: number | null; native: boolean; contract: string | null; to: string; amountAtomic: string }

/**
 * Sends an exact amount from an injected EVM wallet (MetaMask, Rabby, Coinbase
 * Wallet…): switches chain, then a native transfer or an ERC-20 transfer.
 * Used by the checkout (customer pays) and by payouts (merchant pays out).
 */
export const sendWithInjectedWallet = async (transfer: InjectedTransfer): Promise<string> => {
  const ethereum = injectedEthereum()
  if (!ethereum) throw new Error('NO_WALLET')
  if (!transfer.evmChainId) throw new Error('Unsupported network')
  const [from] = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[]
  const chainId = `0x${transfer.evmChainId.toString(16)}`
  const current = (await ethereum.request({ method: 'eth_chainId' })) as string
  if (current.toLowerCase() !== chainId) {
    await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  }
  const amount = BigInt(transfer.amountAtomic)
  const tx = transfer.native
    ? { from, to: transfer.to, value: `0x${amount.toString(16)}` }
    : { from, to: transfer.contract, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [transfer.to as Address, amount] }) }
  return (await ethereum.request({ method: 'eth_sendTransaction', params: [tx] })) as string
}

export const payWithInjectedWallet = (asset: PublicAsset, option: PaymentOption): Promise<string> =>
  sendWithInjectedWallet({ evmChainId: asset.evmChainId, native: asset.native, contract: asset.contract, to: option.address, amountAtomic: option.amount_atomic })

/** Arbitrary contract call signed in the merchant's browser wallet (SmartSweep factory deploy, sweeps). */
export const sendContractCall = async (call: { chainId: number; to: string; data: string; value?: bigint }): Promise<string> => {
  const ethereum = injectedEthereum()
  if (!ethereum) throw new Error('NO_WALLET')
  const [from] = (await ethereum.request({ method: 'eth_requestAccounts' })) as string[]
  const chainId = `0x${call.chainId.toString(16)}`
  const current = (await ethereum.request({ method: 'eth_chainId' })) as string
  if (current.toLowerCase() !== chainId) await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  return (await ethereum.request({ method: 'eth_sendTransaction', params: [{ from, to: call.to, data: call.data, ...(call.value ? { value: `0x${call.value.toString(16)}` } : {}) }] })) as string
}

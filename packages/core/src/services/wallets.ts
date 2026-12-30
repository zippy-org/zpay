import { base58 } from '@scure/base'
import { randomBytes, randomInt } from 'node:crypto'
import { db, type DbClient, type Wallet } from '@zpay/db'
import { predictDepositAddress, predictFactoryAddress, paymentSalt } from '@zpay/contracts'
import type { Address } from 'viem'
import { assetsForChain, customTokenToAsset, findChain, getChain, networkFor, type AssetDef, type Network, type WalletKind } from '../assets'
import { LightningNode, type LightningConfig } from '../chains/adapters/lightning'
import { MoneroRpc, MoneroScanner, type MoneroConfig } from '../chains/adapters/monero'
import { EvmScanner } from '../chains/adapters/evm'
import { deriveAddress, isValidAddress, normalizeEvmAddress, parseExtendedPublicKey, parseKeyOrDescriptor, previewAddresses, resolveScriptType, type ScriptType } from '../chains/derivation'
import { getScanner } from '../chains/registry'
import { decrypt, encrypt } from '../lib/encryption'
import { invalid, notFound } from '../lib/errors'
import { newId, randomBase62 } from '../lib/ids'
import { audit } from './audit'
import type { Ctx } from './context'
import { requirePermission } from './guard'
import { getEndpointOverrides } from './server'

export type XpubWalletConfig = { xpub: string; scriptType?: ScriptType; branch?: number; fingerprint?: string; versionName?: string }
export type SmartSweepWalletConfig = { collector: string; factory: string }
export type MemoWalletConfig = { address: string }
export type LightningWalletConfig = { implementation: LightningConfig['implementation']; url: string; secretEncrypted: string; alias?: string }
export type MoneroWalletConfig = { url: string; username?: string; passwordEncrypted?: string; accountIndex: number; primaryAddress?: string }

export type CreateWalletInput = {
  chain: string
  kind: WalletKind
  label?: string
  assets?: string[]
  confirmations?: number | null
  /** kind-specific raw input */
  xpub?: string
  scriptType?: ScriptType
  collector?: string
  address?: string
  lightning?: { implementation: LightningConfig['implementation']; url: string; secret: string }
  monero?: { url: string; username?: string; password?: string; accountIndex?: number }
}

/** Store custom tokens as registry assets for a network. */
export const customAssets = async (storeId: string, livemode: boolean): Promise<AssetDef[]> => {
  const tokens = await db.customToken.findMany({ where: { storeId, livemode } })
  return tokens.map(token => customTokenToAsset({ ...token, livemode }))
}

export const lightningConfigOf = (wallet: Pick<Wallet, 'config'>): LightningConfig => {
  const config = wallet.config as LightningWalletConfig
  const secret = decrypt(config.secretEncrypted)
  switch (config.implementation) {
    case 'lnd':
      return { implementation: 'lnd', url: config.url, macaroon: secret }
    case 'cln':
      return { implementation: 'cln', url: config.url, rune: secret }
    case 'lnbits':
      return { implementation: 'lnbits', url: config.url, apiKey: secret }
  }
}

export const moneroConfigOf = (wallet: Pick<Wallet, 'config'>): MoneroConfig => {
  const config = wallet.config as MoneroWalletConfig
  return { url: config.url, username: config.username, password: config.passwordEncrypted ? decrypt(config.passwordEncrypted) : undefined, accountIndex: config.accountIndex }
}

/** Validates kind-specific input; returns the persisted config and a preview for the UI. */
export const buildWalletConfig = async (input: CreateWalletInput, network: Network): Promise<{ config: Record<string, unknown>; preview: string[] }> => {
  const chain = findChain(input.chain)
  if (!chain) throw invalid('unknown_chain', `Unknown chain ${input.chain}`, 'chain')
  if (!chain.walletKinds.includes(input.kind)) throw invalid('unsupported_kind', `${chain.name} does not support ${input.kind} wallets`, 'kind')
  switch (input.kind) {
    case 'xpub': {
      if (!input.xpub?.trim()) throw invalid('missing_xpub', 'Paste your extended public key', 'xpub')
      try {
        const descriptor = parseKeyOrDescriptor(input.xpub)
        const parsed = parseExtendedPublicKey(descriptor.key)
        const config: XpubWalletConfig = { xpub: input.xpub.trim(), branch: descriptor.branch, fingerprint: parsed.fingerprint, versionName: parsed.versionName }
        if (chain.family === 'utxo') config.scriptType = resolveScriptType(chain, { xpub: input.xpub.trim(), scriptType: input.scriptType })
        return { config, preview: previewAddresses(chain.id, network, config, 5) }
      } catch (error) {
        throw invalid('invalid_xpub', (error as Error).message, 'xpub')
      }
    }
    case 'smartsweep': {
      if (!input.collector || !isValidAddress(chain.id, network, input.collector)) throw invalid('invalid_collector', 'Enter the address of your cold wallet', 'collector')
      const config: SmartSweepWalletConfig = { collector: normalizeEvmAddress(input.collector), factory: predictFactoryAddress() }
      const preview = [0, 1, 2].map(index => predictDepositAddress(config.factory as Address, config.collector as Address, paymentSalt(`preview-${index}`)))
      return { config, preview }
    }
    case 'memo': {
      if (!input.address || !isValidAddress(chain.id, network, input.address)) throw invalid('invalid_address', `Enter a valid ${chain.name} address`, 'address')
      return { config: { address: input.address.trim() } satisfies MemoWalletConfig, preview: [input.address.trim()] }
    }
    case 'lightning': {
      const ln = input.lightning
      if (!ln?.url || !ln.secret) throw invalid('invalid_lightning', 'Enter the node URL and its credentials', 'lightning')
      const node = new LightningNode(
        ln.implementation === 'lnd' ? { implementation: 'lnd', url: ln.url, macaroon: ln.secret } : ln.implementation === 'cln' ? { implementation: 'cln', url: ln.url, rune: ln.secret } : { implementation: 'lnbits', url: ln.url, apiKey: ln.secret },
      )
      const info = await node.info().catch((error: Error) => {
        throw invalid('lightning_unreachable', `Could not reach the node: ${error.message}`, 'lightning')
      })
      return { config: { implementation: ln.implementation, url: ln.url, secretEncrypted: encrypt(ln.secret), alias: info.alias } satisfies LightningWalletConfig, preview: [info.alias] }
    }
    case 'monero': {
      const xmr = input.monero
      if (!xmr?.url) throw invalid('invalid_monero', 'Enter the monero-wallet-rpc URL', 'monero')
      const rpc = new MoneroRpc({ url: xmr.url, username: xmr.username, password: xmr.password, accountIndex: xmr.accountIndex ?? 0 })
      const primary = await rpc.call<{ address: string }>('get_address', { account_index: xmr.accountIndex ?? 0 }).catch((error: Error) => {
        throw invalid('monero_unreachable', `Could not reach monero-wallet-rpc: ${error.message}`, 'monero')
      })
      return {
        config: { url: xmr.url, username: xmr.username, passwordEncrypted: xmr.password ? encrypt(xmr.password) : undefined, accountIndex: xmr.accountIndex ?? 0, primaryAddress: primary.address } satisfies MoneroWalletConfig,
        preview: [primary.address],
      }
    }
  }
}

export const previewWallet = (ctx: Ctx, input: CreateWalletInput) => buildWalletConfig(input, networkFor(ctx.livemode))

export const createWallet = async (ctx: Ctx, input: CreateWalletInput) => {
  requirePermission(ctx, 'wallets:write')
  const network = networkFor(ctx.livemode)
  const { config } = await buildWalletConfig(input, network)
  const available = assetsForChain(input.chain, network, await customAssets(ctx.storeId, ctx.livemode)).map(asset => asset.code)
  const assets = (input.assets?.length ? input.assets : available).filter(code => available.includes(code))
  if (!assets.length) throw invalid('no_assets', 'Select at least one asset', 'assets')
  const wallet = await db.wallet.create({
    data: {
      id: newId('wallet'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      chain: input.chain,
      kind: input.kind,
      label: input.label?.trim() || `${getChain(input.chain).name} ${input.kind === 'smartsweep' ? 'SmartSweep' : input.kind}`,
      config: config as object,
      assets,
      confirmations: input.confirmations ?? null,
    },
  })
  await audit(ctx, 'wallet.created', { type: 'wallet', id: wallet.id }, { chain: input.chain, kind: input.kind })
  return wallet
}

export const listWallets = (ctx: Ctx, includeArchived = false) =>
  db.wallet.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(includeArchived ? {} : { archivedAt: null }) }, orderBy: { createdAt: 'asc' } })

export const getWallet = async (ctx: Ctx, id: string) => {
  const wallet = await db.wallet.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!wallet) throw notFound('wallet', id)
  return wallet
}

export const updateWallet = async (ctx: Ctx, id: string, patch: { label?: string; assets?: string[]; enabled?: boolean; confirmations?: number | null }) => {
  requirePermission(ctx, 'wallets:write')
  const wallet = await getWallet(ctx, id)
  let assets: string[] | undefined
  if (patch.assets) {
    const available = assetsForChain(wallet.chain, networkFor(ctx.livemode), await customAssets(ctx.storeId, ctx.livemode)).map(asset => asset.code)
    assets = patch.assets.filter(code => available.includes(code))
    if (!assets.length) throw invalid('no_assets', 'Select at least one asset', 'assets')
  }
  const updated = await db.wallet.update({
    where: { id },
    data: {
      ...(patch.label !== undefined ? { label: patch.label } : {}),
      ...(assets ? { assets } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.confirmations !== undefined ? { confirmations: patch.confirmations } : {}),
    },
  })
  await audit(ctx, 'wallet.updated', { type: 'wallet', id }, patch)
  return updated
}

export const archiveWallet = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'wallets:write')
  await getWallet(ctx, id)
  await db.wallet.update({ where: { id }, data: { archivedAt: new Date(), enabled: false } })
  await audit(ctx, 'wallet.archived', { type: 'wallet', id })
}

export const listDerivedAddresses = async (ctx: Ctx, walletId: string, take = 100) => {
  await getWallet(ctx, walletId)
  return db.derivedAddress.findMany({ where: { walletId }, orderBy: { index: 'desc' }, take })
}

/** Custom tokens */
export const addCustomToken = async (ctx: Ctx, input: { chain: string; contract: string; symbol: string; name: string; decimals: number }) => {
  requirePermission(ctx, 'wallets:write')
  const chain = getChain(input.chain)
  if (!['evm', 'tron', 'solana', 'ton'].includes(chain.family)) throw invalid('unsupported_chain', 'Custom tokens are supported on EVM, Tron, Solana and TON', 'chain')
  if (!isValidAddress(chain.id, networkFor(ctx.livemode), input.contract)) throw invalid('invalid_contract', 'Invalid token contract address', 'contract')
  if (!Number.isInteger(input.decimals) || input.decimals < 0 || input.decimals > 36) throw invalid('invalid_decimals', 'Decimals must be between 0 and 36', 'decimals')
  if (!/^[A-Za-z0-9.]{1,12}$/.test(input.symbol)) throw invalid('invalid_symbol', 'Symbol must be 1-12 letters or digits', 'symbol')
  return db.customToken.create({
    data: {
      id: newId('token'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      chain: chain.id,
      contract: chain.family === 'evm' ? normalizeEvmAddress(input.contract) : input.contract.trim(),
      symbol: input.symbol.toUpperCase(),
      name: input.name.trim() || input.symbol.toUpperCase(),
      decimals: input.decimals,
    },
  })
}

export const listCustomTokens = (ctx: Ctx) => db.customToken.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode }, orderBy: { createdAt: 'asc' } })

export const removeCustomToken = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'wallets:write')
  await db.customToken.deleteMany({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
}

// ───────────── Destination allocation (used when quoting) ─────────────

export type Destination = { address: string; memo: string; derivedAddressId?: string; extra: Record<string, unknown> }

/** Atomically reserves the next derivation index of a wallet. */
const nextIndex = async (client: DbClient, walletId: string) => {
  const updated = await client.wallet.update({ where: { id: walletId }, data: { nextIndex: { increment: 1 } }, select: { nextIndex: true } })
  return updated.nextIndex - 1
}

const derivedAddressFor = (wallet: Wallet, network: Network, index: number, id: string): string => {
  if (wallet.kind === 'smartsweep') {
    const config = wallet.config as SmartSweepWalletConfig
    return predictDepositAddress(config.factory as Address, config.collector as Address, paymentSalt(id))
  }
  return deriveAddress(wallet.chain, network, wallet.config as XpubWalletConfig, index)
}

const MEMO_GENERATORS: Record<string, () => string> = {
  solana: () => base58.encode(randomBytes(32)),
  ton: () => `ZP${randomBase62(10).toUpperCase()}`,
  xrp: () => String(randomInt(10_000, 4_294_967_295)),
  stellar: () => `ZP${randomBase62(10).toUpperCase()}`,
}

/**
 * Picks where the customer pays: a derived/forwarder address (unique per invoice,
 * shared by every asset of the chain) or the merchant address + a unique memo.
 * Lightning invoices are created by `createLightningRequest` because they embed the amount.
 */
export const allocateDestination = async (
  client: DbClient,
  wallet: Wallet,
  invoice: { id: string; expiresAt: Date },
  network: Network,
): Promise<Destination> => {
  if (wallet.kind === 'xpub' || wallet.kind === 'smartsweep') {
    const existing = await client.derivedAddress.findFirst({ where: { walletId: wallet.id, invoiceId: invoice.id } })
    if (existing) return { address: existing.address, memo: '', derivedAddressId: existing.id, extra: { index: existing.index } }
    const store = await client.store.findUniqueOrThrow({ where: { id: wallet.storeId }, select: { settings: true } })
    const recycle = (store.settings as { recycleAddresses?: boolean })?.recycleAddresses !== false && wallet.kind === 'xpub' && getChain(wallet.chain).family === 'utxo'
    if (recycle) {
      // Only addresses that never received anything and whose quarantine elapsed.
      const candidate = await client.derivedAddress.findFirst({
        where: { walletId: wallet.id, status: 'available', firstSeenAt: null, reservedUntil: { lt: new Date() } },
        orderBy: { index: 'asc' },
      })
      if (candidate) {
        const claimed = await client.derivedAddress.updateMany({
          where: { id: candidate.id, status: 'available' },
          data: { status: 'reserved', invoiceId: invoice.id, reservedUntil: invoice.expiresAt },
        })
        if (claimed.count === 1) return { address: candidate.address, memo: '', derivedAddressId: candidate.id, extra: { index: candidate.index, recycled: true } }
      }
    }
    const index = await nextIndex(client, wallet.id)
    const id = newId('address')
    const address = derivedAddressFor(wallet, network, index, id)
    await client.derivedAddress.create({ data: { id, walletId: wallet.id, chain: wallet.chain, index, address, status: 'reserved', invoiceId: invoice.id, reservedUntil: invoice.expiresAt } })
    const extra: Record<string, unknown> = { index }
    if (wallet.kind === 'smartsweep') Object.assign(extra, { salt: paymentSalt(id), factory: (wallet.config as SmartSweepWalletConfig).factory, collector: (wallet.config as SmartSweepWalletConfig).collector })
    return { address, memo: '', derivedAddressId: id, extra }
  }
  if (wallet.kind === 'memo') {
    const address = (wallet.config as MemoWalletConfig).address
    const generate = MEMO_GENERATORS[getChain(wallet.chain).family]
    if (!generate) throw invalid('unsupported_wallet', 'This wallet cannot generate memos')
    for (let attempt = 0; attempt < 5; attempt++) {
      const memo = generate()
      const clash = await client.paymentOption.findFirst({ where: { address, memo, active: true } })
      if (!clash) return { address, memo, extra: {} }
    }
    throw invalid('memo_exhausted', 'Could not allocate a unique payment reference, try again')
  }
  if (wallet.kind === 'monero') {
    const existing = await client.derivedAddress.findFirst({ where: { walletId: wallet.id, invoiceId: invoice.id } })
    if (existing) return { address: existing.address, memo: '', derivedAddressId: existing.id, extra: { subaddressIndex: existing.index } }
    const scanner = new MoneroScanner(network, moneroConfigOf(wallet))
    const sub = await scanner.createSubaddress(invoice.id)
    const id = newId('address')
    await client.derivedAddress.create({ data: { id, walletId: wallet.id, chain: wallet.chain, index: sub.index, address: sub.address, status: 'reserved', invoiceId: invoice.id, reservedUntil: invoice.expiresAt } })
    return { address: sub.address, memo: '', derivedAddressId: id, extra: { subaddressIndex: sub.index } }
  }
  throw invalid('unsupported_wallet', `Use createLightningRequest for ${wallet.kind} wallets`)
}

export const createLightningRequest = async (wallet: Wallet, amountSats: bigint, description: string, expirySeconds: number, label: string): Promise<Destination & { expiresAt: Date }> => {
  const node = new LightningNode(lightningConfigOf(wallet))
  const invoice = await node.createInvoice(amountSats, description, expirySeconds, label)
  return { address: invoice.bolt11, memo: invoice.paymentHash, extra: { paymentHash: invoice.paymentHash }, expiresAt: invoice.expiresAt }
}

/** Best-effort current EVM block, stored on quotes so scanning starts at the right height. */
export const currentEvmBlock = async (chain: string, network: Network): Promise<string | undefined> => {
  try {
    const scanner = getScanner(chain, network, await getEndpointOverrides())
    if (scanner instanceof EvmScanner) return (await scanner.blockNumber()).toString()
  } catch {
    // scanning falls back to a short lookback window
  }
  return undefined
}

/** Releases addresses of finished invoices that never received funds (gap-limit hygiene). */
export const releaseUnusedAddresses = async (quarantineHours = 72) => {
  const cutoff = new Date(Date.now() - quarantineHours * 3_600_000)
  const stale = await db.derivedAddress.findMany({
    where: { status: 'reserved', firstSeenAt: null, reservedUntil: { lt: cutoff }, wallet: { kind: 'xpub' } },
    select: { id: true, invoiceId: true },
    take: 500,
  })
  let released = 0
  for (const address of stale) {
    const invoice = address.invoiceId ? await db.invoice.findUnique({ where: { id: address.invoiceId }, select: { status: true, monitoringUntil: true } }) : null
    if (invoice && (['open', 'processing'].includes(invoice.status) || invoice.monitoringUntil > cutoff)) continue
    const payments = address.invoiceId ? await db.payment.count({ where: { invoiceId: address.invoiceId } }) : 0
    if (payments > 0) continue
    await db.derivedAddress.update({ where: { id: address.id }, data: { status: 'available', invoiceId: null, reservedUntil: new Date() } })
    released++
  }
  return released
}

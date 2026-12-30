import { z } from 'zod'
import * as core from '@zpay/core'
import { publicProcedure, router, storeProcedure } from '../trpc'
import { publicAssets } from './public'

const kind = z.enum(['xpub', 'smartsweep', 'memo', 'lightning', 'monero'])
const createInput = z.object({
  chain: z.string(),
  kind,
  label: z.string().max(80).optional(),
  assets: z.array(z.string()).optional(),
  confirmations: z.number().int().min(0).max(1000).nullable().optional(),
  xpub: z.string().max(400).optional(),
  scriptType: z.enum(['p2pkh', 'p2sh-p2wpkh', 'p2wpkh', 'p2tr']).optional(),
  collector: z.string().max(120).optional(),
  address: z.string().max(200).optional(),
  lightning: z.object({ implementation: z.enum(['lnd', 'cln', 'lnbits']), url: z.string().url(), secret: z.string().min(1) }).optional(),
  monero: z.object({ url: z.string().url(), username: z.string().optional(), password: z.string().optional(), accountIndex: z.number().int().min(0).optional() }).optional(),
})

export const walletsRouter = router({
  /** Static registry for pickers (chains, networks, assets, address strategies). */
  registry: publicProcedure.query(() => ({
    chains: core.CHAINS.map(chain => ({
      id: chain.id,
      name: chain.name,
      family: chain.family,
      nativeAsset: chain.nativeAsset,
      walletKinds: chain.walletKinds,
      color: chain.color,
      defaultConfirmations: chain.defaultConfirmations,
      blockTimeSec: chain.blockTimeSec,
      networks: { mainnet: chain.networks.mainnet.label, testnet: chain.networks.testnet.label },
      scriptTypes: chain.family === 'utxo' ? core.supportedScriptTypes(chain) : [],
    })),
    assets: core.ASSETS.map(asset => ({ code: asset.code, symbol: asset.symbol, name: asset.name, chain: asset.chain, decimals: asset.decimals, native: asset.native, color: asset.color, rank: asset.rank, peg: asset.peg ?? null, networks: asset.native ? ['mainnet', 'testnet'] : Object.keys(asset.contract ?? {}) })),
    factory: core.predictFactoryAddressSafe(),
  })),

  list: storeProcedure.input(z.object({ includeArchived: z.boolean().optional() }).optional()).query(async ({ input, ctx }) => (await core.listWallets(ctx.zctx, input?.includeArchived)).map(core.serializeWallet)),

  get: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const wallet = await core.getWallet(ctx.zctx, input.id)
    const addresses = await core.listDerivedAddresses(ctx.zctx, input.id, 50)
    const network = core.networkFor(ctx.zctx.livemode)
    return {
      wallet: core.serializeWallet(wallet),
      network,
      addresses: addresses.map(address => ({ id: address.id, index: address.index, address: address.address, status: address.status, invoiceId: address.invoiceId, firstSeenAt: address.firstSeenAt, sweptAt: address.sweptAt, createdAt: address.createdAt, explorerUrl: core.explorerAddressUrl(wallet.chain, network, address.address) || null })),
    }
  }),

  preview: storeProcedure.input(createInput).mutation(async ({ input, ctx }) => {
    const { preview } = await core.previewWallet(ctx.zctx, input)
    return { preview }
  }),
  create: storeProcedure.input(createInput).mutation(async ({ input, ctx }) => core.serializeWallet(await core.createWallet(ctx.zctx, input))),
  update: storeProcedure
    .input(z.object({ id: z.string(), label: z.string().max(80).optional(), assets: z.array(z.string()).optional(), enabled: z.boolean().optional(), confirmations: z.number().int().min(0).max(1000).nullable().optional() }))
    .mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeWallet(await core.updateWallet(ctx.zctx, id, patch))),
  archive: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.archiveWallet(ctx.zctx, input.id).then(() => ({ ok: true }))),

  customTokens: storeProcedure.query(async ({ ctx }) => (await core.listCustomTokens(ctx.zctx)).map(token => ({ ...token, code: core.customTokenToAsset({ ...token, livemode: ctx.zctx.livemode }).code }))),
  addCustomToken: storeProcedure
    .input(z.object({ chain: z.string(), contract: z.string(), symbol: z.string(), name: z.string(), decimals: z.number().int() }))
    .mutation(({ input, ctx }) => core.addCustomToken(ctx.zctx, input)),
  removeCustomToken: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.removeCustomToken(ctx.zctx, input.id).then(() => ({ ok: true }))),

  paymentAssets: storeProcedure.query(async ({ ctx }) => {
    const assets = await core.availablePaymentAssets(ctx.zctx.storeId, ctx.zctx.livemode)
    return publicAssets(assets).map((asset, index) => ({ ...asset, walletId: assets[index]!.walletId }))
  }),

  // ── SmartSweep ──
  factoryStatus: storeProcedure.input(z.object({ chain: z.string() })).query(({ input, ctx }) => core.factoryStatus(input.chain, ctx.zctx.livemode)),
  sweepable: storeProcedure.input(z.object({ walletId: z.string() })).query(async ({ input, ctx }) => {
    const result = await core.listSweepable(ctx.zctx, input.walletId)
    return { rows: result.rows }
  }),
  buildSweep: storeProcedure.input(z.object({ walletId: z.string(), addressIds: z.array(z.string()).min(1).max(100) })).mutation(({ input, ctx }) => core.buildSweepTransaction(ctx.zctx, input.walletId, input.addressIds)),
  recordSweep: storeProcedure.input(z.object({ walletId: z.string(), addressIds: z.array(z.string()), txid: z.string() })).mutation(({ input, ctx }) => core.recordSweep(ctx.zctx, input)),
  sweeps: storeProcedure.input(z.object({ walletId: z.string().optional() }).optional()).query(async ({ input, ctx }) =>
    (await core.listSweeps(ctx.zctx))
      .filter(sweep => !input?.walletId || sweep.walletId === input.walletId)
      .map(sweep => ({ id: sweep.id, walletId: sweep.walletId, chain: sweep.chain, status: sweep.status, txid: sweep.txid, initiator: sweep.initiator, addresses: sweep.addresses.length, error: sweep.error || null, createdAt: sweep.createdAt, explorerUrl: core.explorerTxUrl(sweep.chain, sweep.network as core.Network, sweep.txid) || null })),
  ),
  setHotWallet: storeProcedure
    .input(z.object({ walletId: z.string(), privateKey: z.string().nullable().optional(), minUsd: z.number().min(1).max(1_000_000).optional() }))
    .mutation(({ input, ctx }) => core.setHotWallet(ctx.zctx, input.walletId, { privateKey: input.privateKey, minUsd: input.minUsd })),
})

/**
 * Demo seed: two realistic merchant stores with ~4 months of crypto payment history,
 * so every dashboard screen has organic data (sales demos, screenshots, UI work).
 * Modeled on Paymask's prisma/seed/seedDemoDashboard.ts.
 *
 *   pnpm db:seed:demo
 *
 * Accounts (password DemoPass!2026 for all):
 *   demo@zpay.local     owner of "Atelier Nova" (EUR, e-commerce) and "Trading Academy" (USD, SaaS), server admin
 *   camille@zpay.local  admin · yanis@zpay.local developer · sarah@zpay.local analyst
 *
 * Local databases only. Idempotent: each run deletes the demo users and their stores,
 * then regenerates history up to "now" (deterministic PRNG, same shape every run).
 * Wallets are watch-only keys derived from DEMO_MNEMONIC, stored in the gitignored
 * .dev-credentials.local at the repo root (created on first run) so funds are never lost.
 * Each store also gets Monero wallets (live + stagenet) served by `pnpm dev:monero`.
 */
import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { HDKey } from '@scure/bip32'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { base58 } from '@scure/base'
import { ed25519 } from '@noble/curves/ed25519.js'
import { mnemonicToAccount } from 'viem/accounts'
import { DEMO_MONERO_RPC_URL, moneroAddress, moneroKeys } from './demo-monero'
import type { Address } from 'viem'
import { db, Prisma } from '@zpay/db'
import { paymentSalt, predictDepositAddress, predictFactoryAddress } from '@zpay/contracts'
import {
  buildPaymentUri,
  buildWalletConfig,
  deriveAddress,
  encrypt,
  findAsset,
  hashPassword,
  newId,
  newToken,
  randomBase62,
  serializeCheckoutSession,
  serializeInvoice,
  serializePayout,
  serializeRefund,
  serializeSubscription,
  sha256Hex,
  storeSettingsSchema,
  THEME_PRESETS,
  themeConfigSchema,
  toAtomic,
  type XpubWalletConfig,
} from '../src'

const databaseUrl = process.env.DATABASE_URL ?? ''
if (!/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(databaseUrl)) {
  console.error('seed-demo: refusing to run against a non-local DATABASE_URL')
  process.exit(1)
}

const PASSWORD = 'DemoPass!2026'
const USERS = [
  { email: 'demo@zpay.local', name: 'Alex Laurent', role: 'owner' },
  { email: 'camille@zpay.local', name: 'Camille Roux', role: 'admin' },
  { email: 'yanis@zpay.local', name: 'Yanis Benali', role: 'developer' },
  { email: 'sarah@zpay.local', name: 'Sarah Klein', role: 'analyst' },
] as const

const DAY = 86_400_000
const HOUR = 3_600_000
const NOW = Date.now()

// ───────────── deterministic randomness ─────────────
let state = 42
const random = () => {
  state = (state * 16807) % 2147483647
  return (state - 1) / 2147483646
}
const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!
const weighted = <T,>(entries: ReadonlyArray<readonly [T, number]>): T => {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = random() * total
  for (const [value, weight] of entries) if ((roll -= weight) <= 0) return value
  return entries[entries.length - 1]![0]
}
const hex = (bytes: number) => Array.from({ length: bytes }, () => Math.floor(random() * 256).toString(16).padStart(2, '0')).join('')
const b58 = (bytes: number) => base58.encode(Uint8Array.from({ length: bytes }, () => Math.floor(random() * 256)))
/** Recent days are denser (business growing), like Paymask's recency curve. */
const pastDate = (maxDays: number) => new Date(NOW - Math.floor(Math.pow(random(), 1.6) * maxDays * DAY) - Math.floor(random() * HOUR))

// ───────────── people ─────────────
const FIRST = ['Lucas', 'Emma', 'Noah', 'Olivia', 'Liam', 'Mia', 'Hugo', 'Chloé', 'Louis', 'Jade', 'Arthur', 'Léa', 'Gabriel', 'Inès', 'Jules', 'Sofia', 'Adam', 'Alice', 'Paul', 'Zoé', 'Diego', 'Carolina', 'Henrique', 'Theo', 'Maya', 'Ethan', 'Nora', 'Kenji', 'Amara', 'Lena']
const LAST = ['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Simon', 'Michel', 'Garcia', 'Lefebvre', 'Roux', 'Fournier', 'Moreno', 'Costa', 'Silva', 'Schmidt', 'Rossi', 'Novak', 'Nguyen', 'Okafor', 'Tanaka', 'Haddad', 'Jansen']
const DOMAINS = ['gmail.com', 'outlook.com', 'proton.me', 'icloud.com', 'yahoo.fr', 'hotmail.com', 'pm.me']
const COUNTRIES = ['FR', 'FR', 'FR', 'BE', 'CH', 'DE', 'ES', 'IT', 'US', 'GB', 'BR', 'CA', 'NL', 'PT', 'AE', 'SG']
const person = () => {
  const first = pick(FIRST)
  const last = pick(LAST)
  const email = `${first}.${last}${Math.floor(random() * 90) + 10}@${pick(DOMAINS)}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  return { name: `${first} ${last}`, email, country: pick(COUNTRIES) }
}

// ───────────── market (USD price of one unit) ─────────────
const USD: Record<string, number> = { BTC: 81_200, ETH: 3_150, ETH_BASE: 3_150, SOL: 168, TRX: 0.33 }
const FX: Record<string, number> = { USD: 1, EUR: 0.925 }
/** Fiat price of one unit at a date: stablecoins pegged, others drift ±8 % over the period. */
const priceAt = (asset: string, currency: string, at: Date) => {
  const def = findAsset(asset)!
  const base = def.peg ? (def.peg === 'EUR' ? 1 / FX.EUR! : 1) : USD[asset]!
  const days = (NOW - at.getTime()) / DAY
  const drift = def.peg ? 1 : 1 + 0.08 * Math.sin(days / 17 + asset.length) - 0.03 * (days / 120)
  return base * drift * FX[currency]!
}

// ───────────── keys ─────────────
const repoRoot = join(import.meta.dirname, '..', '..', '..')
const credentialsFile = join(repoRoot, '.dev-credentials.local')
const loadMnemonic = () => {
  const existing = existsSync(credentialsFile) ? readFileSync(credentialsFile, 'utf8').match(/^DEMO_MNEMONIC=(.+)$/m)?.[1]?.trim() : undefined
  if (existing && validateMnemonic(existing, wordlist)) return existing
  const mnemonic = generateMnemonic(wordlist, 128)
  appendFileSync(credentialsFile, `\n# Watch-only demo wallets of pnpm db:seed:demo (BTC m/84'/0'/0', Tron m/44'/195'/0', EVM collector m/44'/60'/0'/0/0, Solana = ed25519 key sha256(seed||"zpay-demo-solana"))\nDEMO_MNEMONIC=${mnemonic}\n`)
  return mnemonic
}

type WalletPlan = { chain: string; kind: 'xpub' | 'smartsweep' | 'memo' | 'monero'; label: string; assets: string[]; config: Record<string, unknown>; livemode: boolean }

const walletPlans = async (mnemonic: string, account: number): Promise<WalletPlan[]> => {
  const seed = mnemonicToSeedSync(mnemonic)
  const root = HDKey.fromMasterSeed(seed)
  const btcXpub = root.derive(`m/84'/0'/${account}'`).publicExtendedKey
  const tronXpub = root.derive(`m/44'/195'/${account}'`).publicExtendedKey
  const tronTestXpub = root.derive(`m/44'/195'/${account + 10}'`).publicExtendedKey
  const collector = mnemonicToAccount(mnemonic, { accountIndex: account }).address
  const solana = base58.encode(ed25519.getPublicKey(Uint8Array.from(Buffer.from(sha256Hex(Buffer.concat([seed, Buffer.from(`zpay-demo-solana-${account}`)])), 'hex'))))
  // One wallet-rpc account per store (major index), served by pnpm dev:monero.
  const xmr = moneroKeys(seed)
  const monero = (net: 'mainnet' | 'stagenet') => ({ url: DEMO_MONERO_RPC_URL[net], accountIndex: account, primaryAddress: moneroAddress(xmr, net, account, 0) })
  const xpub = async (chain: string, key: string, livemode: boolean, scriptType?: 'p2wpkh') => (await buildWalletConfig({ chain, kind: 'xpub', xpub: key, scriptType }, livemode ? 'mainnet' : 'testnet')).config
  return [
    { chain: 'tron', kind: 'xpub', label: 'Tron · Ledger', assets: ['USDT_TRON', 'TRX'], config: await xpub('tron', tronXpub, true), livemode: true },
    { chain: 'bitcoin', kind: 'xpub', label: 'Bitcoin cold storage', assets: ['BTC'], config: await xpub('bitcoin', btcXpub, true, 'p2wpkh'), livemode: true },
    { chain: 'ethereum', kind: 'smartsweep', label: 'Ethereum treasury', assets: ['USDT_ETHEREUM', 'USDC_ETHEREUM', 'ETH'], config: { collector, factory: predictFactoryAddress() }, livemode: true },
    { chain: 'base', kind: 'smartsweep', label: 'Base treasury', assets: ['USDC_BASE', 'ETH_BASE'], config: { collector, factory: predictFactoryAddress() }, livemode: true },
    { chain: 'solana', kind: 'memo', label: 'Solana · Phantom', assets: ['USDC_SOLANA', 'SOL'], config: { address: solana }, livemode: true },
    { chain: 'tron', kind: 'xpub', label: 'Tron Nile (test)', assets: ['USDT_TRON', 'TRX'], config: await xpub('tron', tronTestXpub, false), livemode: false },
    { chain: 'monero', kind: 'monero', label: 'Monero · view-only', assets: ['XMR'], config: monero('mainnet'), livemode: true },
    { chain: 'monero', kind: 'monero', label: 'Monero Stagenet (test)', assets: ['XMR'], config: monero('stagenet'), livemode: false },
  ]
}

// ───────────── store profiles ─────────────
type ProductPlan = { name: string; description: string; price: number; recurring?: { interval: 'month' | 'year'; trialDays?: number }; weight: number }
type Profile = {
  name: string
  currency: 'EUR' | 'USD'
  website: string
  supportEmail: string
  account: number
  invoices: number
  products: ProductPlan[]
  subscribers: number
  assetMix: ReadonlyArray<readonly [string, number]>
}

const PROFILES: Profile[] = [
  {
    name: 'Atelier Nova',
    currency: 'EUR',
    website: 'https://ateliernova.com',
    supportEmail: 'hello@ateliernova.com',
    account: 0,
    invoices: 380,
    subscribers: 26,
    products: [
      { name: 'Tirage d’art signé — 50×70', description: 'Impression giclée sur papier coton, édition limitée', price: 189, weight: 18 },
      { name: 'Collection Lumière (numérique)', description: '12 fonds d’écran 8K et licence personnelle', price: 39, weight: 30 },
      { name: 'Atelier photo — 1 journée', description: 'Session en studio à Paris, 8 photos retouchées', price: 450, weight: 6 },
      { name: 'Pack presets Lightroom', description: '48 presets + guide d’utilisation', price: 59, weight: 26 },
      { name: 'Commande sur mesure', description: 'Illustration originale, cession de droits incluse', price: 1250, weight: 3 },
      { name: 'Carte cadeau', description: 'Valable un an sur toute la boutique', price: 100, weight: 9 },
      { name: 'Membre de l’Atelier', description: 'Contenu exclusif chaque mois + 15 % sur la boutique', price: 12, recurring: { interval: 'month', trialDays: 7 }, weight: 0 },
    ],
    assetMix: [['USDT_TRON', 30], ['USDC_BASE', 15], ['BTC', 16], ['USDT_ETHEREUM', 10], ['ETH', 8], ['USDC_SOLANA', 11], ['SOL', 6], ['USDC_ETHEREUM', 2], ['TRX', 2]],
  },
  {
    name: 'Trading Academy',
    currency: 'USD',
    website: 'https://tradingacademy.io',
    supportEmail: 'support@tradingacademy.io',
    account: 1,
    invoices: 160,
    subscribers: 120,
    products: [
      { name: 'Starter', description: 'Daily market brief + community access', price: 29, recurring: { interval: 'month' }, weight: 0 },
      { name: 'Pro', description: 'Live sessions, signals and the full course library', price: 79, recurring: { interval: 'month', trialDays: 7 }, weight: 0 },
      { name: 'Pro (annual)', description: 'Pro plan billed yearly, two months free', price: 790, recurring: { interval: 'year' }, weight: 0 },
      { name: 'Elite mentorship', description: 'Weekly 1:1 review with a senior trader', price: 249, recurring: { interval: 'month' }, weight: 0 },
      { name: 'Masterclass: Order flow', description: '6-hour recorded masterclass with exercises', price: 149, weight: 40 },
      { name: '1:1 coaching session', description: '60-minute call, recording included', price: 290, weight: 14 },
      { name: 'Risk management course', description: 'Self-paced course, lifetime access', price: 97, weight: 30 },
    ],
    assetMix: [['USDT_TRON', 38], ['USDC_BASE', 18], ['USDT_ETHEREUM', 12], ['BTC', 12], ['USDC_SOLANA', 10], ['ETH', 6], ['SOL', 4]],
  },
]

// ───────────── cleanup ─────────────
const STORE_TABLES = [
  'apiRequestLog', 'webhookDelivery', 'event', 'webhookEndpoint', 'notification', 'notificationChannel', 'auditLog',
  'sweep', 'payout', 'refund', 'payment', 'paymentOption', 'invoice', 'subscription', 'checkoutSession', 'paymentLink',
  'promotionCode', 'coupon', 'price', 'product', 'balanceTransaction', 'customerBalance', 'portalSession', 'customer',
  'derivedAddress', 'customToken', 'wallet', 'theme', 'apiKey', 'invitation', 'membership',
] as const

const cleanup = async () => {
  const users = await db.user.findMany({ where: { email: { in: USERS.map(user => user.email) } }, include: { memberships: true } })
  const storeIds = [...new Set(users.flatMap(user => user.memberships.filter(m => m.role === 'owner').map(m => m.storeId)))]
  if (storeIds.length) {
    const wallets = await db.wallet.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })
    const customers = await db.customer.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })
    const endpoints = await db.webhookEndpoint.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })
    const invoices = await db.invoice.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })
    const coupons = await db.coupon.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })
    for (const table of STORE_TABLES) {
      const model = (db as unknown as Record<string, { deleteMany: (args: unknown) => Promise<unknown> }>)[table]!
      const where =
        table === 'webhookDelivery' ? { endpointId: { in: endpoints.map(e => e.id) } }
        : table === 'derivedAddress' ? { walletId: { in: wallets.map(w => w.id) } }
        : table === 'paymentOption' ? { invoiceId: { in: invoices.map(i => i.id) } }
        : table === 'promotionCode' ? { couponId: { in: coupons.map(c => c.id) } }
        : table === 'balanceTransaction' || table === 'customerBalance' ? { customerId: { in: customers.map(c => c.id) } }
        : { storeId: { in: storeIds } }
      await model.deleteMany({ where })
    }
    await db.store.deleteMany({ where: { id: { in: storeIds } } })
  }
  await db.user.deleteMany({ where: { email: { in: USERS.map(user => user.email) } } })
}

// ───────────── builders ─────────────
type Ctx = { storeId: string; livemode: boolean }
const eventRows: Prisma.EventCreateManyInput[] = []
const event = (ctx: Ctx, type: string, object: { object: string; id: string } & Record<string, unknown>, at: Date) =>
  eventRows.push({ id: newId('event'), storeId: ctx.storeId, livemode: ctx.livemode, type, objectType: object.object, objectId: object.id, data: JSON.parse(JSON.stringify(object)), createdAt: at })

const fixed = (value: number, currency: string) => (currency === 'JPY' ? Math.round(value).toFixed(0) : value.toFixed(2))

async function seedStore(profile: Profile, users: Array<{ id: string; role: string }>, mnemonic: string) {
  const owner = users[0]!
  const createdAt = new Date(NOW - 128 * DAY)
  const store = await db.store.create({
    data: {
      id: newId('store'),
      name: profile.name,
      defaultCurrency: profile.currency,
      timezone: profile.currency === 'EUR' ? 'Europe/Paris' : 'America/New_York',
      supportEmail: profile.supportEmail,
      websiteUrl: profile.website,
      termsUrl: `${profile.website}/terms`,
      privacyUrl: `${profile.website}/privacy`,
      statementDescriptor: profile.name.toUpperCase().slice(0, 22),
      brandColor: '#8544FA',
      settings: storeSettingsSchema.parse({ underpaymentToleranceBps: 50, rateSpreadPercent: profile.currency === 'EUR' ? 0.5 : 0 }),
      onboardedAt: createdAt,
      createdAt,
    },
  })
  const live: Ctx = { storeId: store.id, livemode: true }
  const test: Ctx = { storeId: store.id, livemode: false }
  await db.membership.createMany({ data: users.map((user, index) => ({ id: newId('membership'), storeId: store.id, userId: user.id, role: user.role, createdAt: new Date(createdAt.getTime() + index * 6 * DAY) })) })
  await db.invitation.create({ data: { id: sha256Hex(newToken()), storeId: store.id, email: 'nadia@agency-partners.com', role: 'support', invitedById: owner.id, expiresAt: new Date(NOW + 5 * DAY), createdAt: new Date(NOW - 2 * DAY) } })

  // themes: ZPay default + a Shopify-style alternative used by one payment link
  const preset = THEME_PRESETS[0]!
  const theme = await db.theme.create({ data: { id: newId('theme'), storeId: store.id, name: preset.name, template: preset.template, isDefault: true, config: themeConfigSchema.parse({ ...preset.config, content: { policyHighlight: profile.currency === 'EUR' ? 'Satisfait ou remboursé 14 jours' : '7-day money-back guarantee' } }), createdAt } })
  const shopTheme = await db.theme.create({ data: { id: newId('theme'), storeId: store.id, name: 'Boutique full page', template: 'shopify', config: themeConfigSchema.parse({ colors: { accent: '#8544FA' }, font: 'jakarta', fields: { collectAddress: 'shipping', collectName: true } }), createdAt: new Date(createdAt.getTime() + 20 * DAY) } })

  // wallets (+ derived addresses created as invoices need them)
  const plans = await walletPlans(mnemonic, profile.account)
  const wallets = await Promise.all(
    plans.map((plan, index) =>
      db.wallet.create({ data: { id: newId('wallet'), storeId: store.id, livemode: plan.livemode, chain: plan.chain, kind: plan.kind, label: plan.label, config: plan.config as object, assets: plan.assets, createdAt: new Date(createdAt.getTime() + index * HOUR) } }),
    ),
  )
  const walletFor = (asset: string, livemode: boolean) => wallets.find(wallet => wallet.livemode === livemode && wallet.assets.includes(asset))!
  const addressRows: Prisma.DerivedAddressCreateManyInput[] = []
  const nextIndex = new Map<string, number>()
  const allocate = (asset: string, invoiceId: string, at: Date, used: boolean, livemode = true) => {
    const wallet = walletFor(asset, livemode)
    if (wallet.kind === 'memo') return { wallet, address: (wallet.config as { address: string }).address, memo: b58(32), derivedAddressId: null as string | null }
    const index = nextIndex.get(wallet.id) ?? 0
    nextIndex.set(wallet.id, index + 1)
    const id = newId('address')
    const address =
      wallet.kind === 'smartsweep'
        ? predictDepositAddress((wallet.config as { factory: string }).factory as Address, (wallet.config as { collector: string }).collector as Address, paymentSalt(id))
        : deriveAddress(wallet.chain, livemode ? 'mainnet' : 'testnet', wallet.config as XpubWalletConfig, index)
    addressRows.push({ id, walletId: wallet.id, chain: wallet.chain, index, address, status: used ? 'used' : 'reserved', invoiceId, reservedUntil: new Date(at.getTime() + DAY), firstSeenAt: used ? new Date(at.getTime() + 4 * 60_000) : null, createdAt: at })
    return { wallet, address, memo: '', derivedAddressId: id }
  }

  // catalog
  const productRows = profile.products.map((plan, index) => {
    const productId = newId('product')
    const at = new Date(createdAt.getTime() + (index + 1) * 3 * HOUR)
    return {
      plan,
      product: { id: productId, storeId: store.id, livemode: true, name: plan.name, description: plan.description, images: [], createdAt: at },
      price: { id: newId('price'), storeId: store.id, livemode: true, productId, currency: profile.currency, unitAmount: plan.price.toFixed(2), type: plan.recurring ? 'recurring' : 'one_time', interval: plan.recurring?.interval ?? null, intervalCount: 1, trialDays: plan.recurring?.trialDays ?? 0, createdAt: at },
    }
  })
  await db.product.createMany({ data: productRows.map(row => row.product) })
  await db.price.createMany({ data: productRows.map(row => row.price) })
  const oneTime = productRows.filter(row => !row.plan.recurring)
  const recurring = productRows.filter(row => row.plan.recurring)
  // a couple of test-mode products for live demos with the simulator
  const testProduct = { id: newId('product'), storeId: store.id, livemode: false, name: oneTime[0]!.plan.name, description: oneTime[0]!.plan.description, images: [], createdAt }
  await db.product.create({ data: testProduct })
  const testPrice = await db.price.create({ data: { id: newId('price'), storeId: store.id, livemode: false, productId: testProduct.id, currency: profile.currency, unitAmount: oneTime[0]!.plan.price.toFixed(2), type: 'one_time', createdAt } })

  // coupons & promotion codes
  const coupons = [
    { name: 'Welcome offer', percentOff: 10, duration: 'once', code: 'WELCOME10', redeemed: 31, valid: true, redeemBy: null },
    { name: 'Black Friday', percentOff: 25, duration: 'once', code: 'BLACKFRIDAY', redeemed: 54, valid: false, redeemBy: new Date(NOW - 18 * DAY) },
    { name: 'Partner discount', percentOff: 15, duration: 'forever', code: 'PARTNER15', redeemed: 9, valid: true, redeemBy: null },
    { name: profile.currency === 'EUR' ? '15 € offerts' : '$15 off', amountOff: 15, duration: 'once', code: 'SAVE15', redeemed: 12, valid: true, redeemBy: null },
  ]
  const couponIds: string[] = []
  for (const [index, coupon] of coupons.entries()) {
    const id = newId('coupon')
    couponIds.push(id)
    await db.coupon.create({
      data: {
        id, storeId: store.id, livemode: true, name: coupon.name, percentOff: coupon.percentOff ?? null, amountOff: coupon.amountOff ?? null, currency: coupon.amountOff ? profile.currency : null,
        duration: coupon.duration, timesRedeemed: coupon.redeemed, valid: coupon.valid, redeemBy: coupon.redeemBy, createdAt: new Date(createdAt.getTime() + (10 + index * 15) * DAY),
        promotionCodes: { create: [{ id: newId('promotionCode'), storeId: store.id, livemode: true, code: coupon.code, timesRedeemed: coupon.redeemed, active: coupon.valid, firstTimeOnly: coupon.code === 'WELCOME10', maxRedemptions: coupon.code === 'BLACKFRIDAY' ? 100 : null, expiresAt: coupon.redeemBy }] },
      },
    })
  }

  // payment links
  const links = oneTime.slice(0, 4).map((row, index) => ({
    id: newId('paymentLink'), storeId: store.id, livemode: true, slug: randomBase62(14), active: index !== 3, name: index === 0 ? 'Instagram bio' : index === 1 ? 'Newsletter' : '',
    lineItems: [{ price: row.price.id, quantity: 1, adjustableQuantity: index === 0 ? { enabled: true, minimum: 1, maximum: 5 } : undefined }],
    allowPromotionCodes: index < 2, collect: { email: true, name: index === 2, address: index === 0 && profile.currency === 'EUR' ? 'shipping' : 'none' },
    allowedAssets: [], themeId: index === 0 && profile.currency === 'EUR' ? shopTheme.id : null, timesRedeemed: 0, createdAt: new Date(createdAt.getTime() + (8 + index * 12) * DAY),
  }))
  await db.paymentLink.createMany({ data: links })

  // customers
  const customerCount = Math.round(profile.invoices * 0.55) + profile.subscribers
  const customers = Array.from({ length: customerCount }, () => {
    const who = person()
    return { id: newId('customer'), storeId: store.id, livemode: true, email: who.email, name: who.name, address: { country: who.country }, createdAt: pastDate(125) }
  })
  await db.customer.createMany({ data: customers, skipDuplicates: true })

  // ───── invoices ─────
  let counter = 0
  const invoiceRows: Prisma.InvoiceCreateManyInput[] = []
  const optionRows: Prisma.PaymentOptionCreateManyInput[] = []
  const paymentRows: Prisma.PaymentCreateManyInput[] = []
  const sessionRows: Prisma.CheckoutSessionCreateManyInput[] = []
  const linkCounts = new Map<string, number>()

  type Outcome = 'paid' | 'expired' | 'canceled' | 'underpaid' | 'overpaid' | 'paid_late' | 'invalid' | 'open' | 'processing' | 'marked'
  const addInvoice = (input: { at: Date; amount: number; description: string; lines: unknown[]; customer?: (typeof customers)[number]; outcome: Outcome; billingReason: string; subscriptionId?: string; linkId?: string; orderId?: string; kind?: string }) => {
    const id = newId('invoice')
    counter += 1
    const { at, amount, outcome, customer } = input
    const currency = profile.currency
    const asset = weighted(profile.assetMix)
    const def = findAsset(asset)!
    const paid = !['expired', 'canceled', 'open'].includes(outcome)
    const rate = priceAt(asset, currency, at)
    const due = toAtomic((amount / rate).toFixed(def.decimals), def.decimals)
    const destination = allocate(asset, id, at, paid || outcome === 'underpaid')
    const expiresAt = new Date(at.getTime() + 60 * 60_000)
    const ratio = outcome === 'underpaid' ? 0.6 : outcome === 'overpaid' ? 1.12 : 1
    const paidAtomic = (due * BigInt(Math.round(ratio * 10_000))) / 10_000n
    const paidFiat = Number(((Number(paidAtomic) / 10 ** def.decimals) * rate).toFixed(2))
    const delay = outcome === 'paid_late' ? 75 * 60_000 : (2 + Math.floor(random() * 25)) * 60_000
    const paidAt = new Date(at.getTime() + delay)
    const confirmed = !['processing', 'invalid'].includes(outcome) && outcome !== 'open'
    const status = outcome === 'paid' || outcome === 'overpaid' || outcome === 'paid_late' || outcome === 'marked' ? 'paid' : outcome === 'underpaid' ? 'expired' : outcome
    invoiceRows.push({
      id, storeId: store.id, livemode: true, number: String(counter).padStart(6, '0'), status, exception: outcome === 'underpaid' || outcome === 'overpaid' || outcome === 'paid_late' || outcome === 'marked' ? outcome : 'none',
      kind: input.kind ?? 'standard', billingReason: input.billingReason, currency, amount: fixed(amount, currency),
      amountPaid: paid ? fixed(outcome === 'marked' ? amount : paidFiat, currency) : '0', amountConfirmed: paid && confirmed ? fixed(outcome === 'marked' ? amount : paidFiat, currency) : '0',
      overpaymentHandled: outcome === 'overpaid' ? fixed(paidFiat - amount, currency) : '0',
      description: input.description, orderId: input.orderId ?? '', lineItems: input.lines as Prisma.InputJsonValue,
      customerId: customer?.id ?? null, customerEmail: customer?.email ?? '', subscriptionId: input.subscriptionId ?? null, toleranceBps: 50,
      expiresAt, monitoringUntil: new Date(expiresAt.getTime() + DAY), paidAt: status === 'paid' ? paidAt : null,
      canceledAt: outcome === 'canceled' ? new Date(at.getTime() + 20 * 60_000) : null, invalidatedAt: outcome === 'invalid' ? new Date(at.getTime() + 3 * HOUR) : null,
      markedReason: outcome === 'marked' ? 'Paid by bank transfer, reconciled manually' : '', createdAt: at,
    })
    if (outcome !== 'canceled' || random() < 0.5) {
      const optionId = newId('paymentOption')
      optionRows.push({
        id: optionId, invoiceId: id, asset, chain: def.chain, network: 'mainnet', walletId: destination.wallet.id, derivedAddressId: destination.derivedAddressId, address: destination.address, memo: destination.memo,
        paymentUri: buildPaymentUri({ asset: def, network: 'mainnet', address: destination.address, memo: destination.memo, amountAtomic: due, label: profile.name, message: `Invoice ${String(counter).padStart(6, '0')}` }),
        amountAtomic: due.toString(), amountFiat: fixed(amount, currency), rate: rate.toFixed(10), quoteExpiresAt: new Date(at.getTime() + 15 * 60_000), active: status === 'open', createdAt: new Date(at.getTime() + 30_000),
      })
      if (paid && outcome !== 'marked') {
        const evm = ['ethereum', 'base'].includes(def.chain)
        const txid = def.chain === 'solana' ? b58(64) : evm ? `0x${hex(32)}` : hex(32)
        const required = def.chain === 'bitcoin' ? 2 : def.chain === 'ethereum' ? 12 : def.chain === 'base' ? 20 : def.chain === 'tron' ? 19 : 1
        const pending = outcome === 'processing'
        paymentRows.push({
          id: newId('payment'), storeId: store.id, livemode: true, invoiceId: id, paymentOptionId: optionId, asset, chain: def.chain, network: 'mainnet', txid, toAddress: destination.address,
          fromAddress: evm ? `0x${hex(20)}` : def.chain === 'tron' ? `T${b58(24).slice(0, 33)}` : '', amountAtomic: paidAtomic.toString(), amountFiat: paidFiat.toFixed(8), rate: rate.toFixed(10),
          confirmations: pending ? Math.max(1, required - 6) : outcome === 'invalid' ? 0 : required + 40, requiredConfirmations: required, blockNumber: BigInt(Math.floor(random() * 1_000_000) + 20_000_000),
          status: outcome === 'invalid' ? 'reorged' : pending ? 'pending' : 'confirmed', detectedBy: def.chain === 'solana' ? 'scan' : 'scan', detectedAt: paidAt, confirmedAt: pending || outcome === 'invalid' ? null : new Date(paidAt.getTime() + 6 * 60_000),
        })
      }
    }
    if (input.linkId) {
      sessionRows.push({
        id: newId('checkoutSession'), storeId: store.id, livemode: true, status: status === 'paid' ? 'complete' : 'expired', mode: 'payment', currency, lineItems: input.lines as Prisma.InputJsonValue,
        amountSubtotal: fixed(amount, currency), amountTotal: fixed(amount, currency), customerId: customer?.id ?? null, customerEmail: customer?.email ?? '', customerDetails: { name: customer?.name ?? '', email: customer?.email ?? '' },
        paymentLinkId: input.linkId, invoiceId: id, allowedAssets: [], expiresAt: new Date(at.getTime() + DAY), completedAt: status === 'paid' ? paidAt : null, createdAt: new Date(at.getTime() - 60_000),
      })
      if (status === 'paid') linkCounts.set(input.linkId, (linkCounts.get(input.linkId) ?? 0) + 1)
    }
    return { id, at, status, paidAt, amount, customer, asset }
  }

  const lineFor = (row: (typeof productRows)[number], quantity = 1) => ({ id: `li_${randomBase62(16)}`, priceId: row.price.id, productId: row.product.id, name: row.plan.name, description: row.plan.description, image: '', unitAmount: row.plan.price.toFixed(2), quantity, adjustableQuantity: null, recurring: null, amount: (row.plan.price * quantity).toFixed(2) })

  // one-time sales: oldest first so numbers grow with time
  const salesDates = Array.from({ length: profile.invoices }, () => pastDate(120)).sort((a, b) => a.getTime() - b.getTime())
  const sales: Array<ReturnType<typeof addInvoice>> = []
  for (const at of salesDates) {
    const row = weighted(oneTime.map(entry => [entry, entry.plan.weight] as const))
    const quantity = row.plan.price < 60 && random() < 0.12 ? 2 : 1
    const ageHours = (NOW - at.getTime()) / HOUR
    const outcome: Outcome =
      // no fake "confirming" payments: the worker would look their tx up on-chain and drop them
      ageHours < 0.9 ? 'open'
      : weighted<Outcome>([['paid', 74], ['expired', 15], ['canceled', 3], ['underpaid', 2.5], ['overpaid', 2], ['paid_late', 1.5], ['marked', 1], ['invalid', 0.5]])
    const link = random() < 0.4 ? pick(links.filter(entry => entry.createdAt < at)) : undefined
    const customer = random() < 0.85 ? pick(customers) : undefined
    sales.push(addInvoice({ at, amount: row.plan.price * quantity, description: row.plan.name, lines: [lineFor(row, quantity)], customer, outcome, billingReason: link ? 'checkout' : 'manual', linkId: link?.id, orderId: !link && random() < 0.5 ? `#${1000 + counter}` : undefined }))
  }

  // subscriptions: monthly/annual cycles from start date until now
  const subscriptionRows: Prisma.SubscriptionCreateManyInput[] = []
  const subscribers = customers.slice(0, profile.subscribers)
  for (const customer of subscribers) {
    const row = recurring.length === 1 ? recurring[0]! : weighted(recurring.map(entry => [entry, entry.plan.name === 'Pro' ? 45 : entry.plan.name === 'Starter' ? 30 : entry.plan.name.includes('annual') ? 12 : 13] as const))
    const subscriptionId = newId('subscription')
    const start = pastDate(118)
    const trialDays = row.plan.recurring!.trialDays ?? 0
    const monthly = row.plan.recurring!.interval === 'month'
    const fate = weighted([['active', 72], ['canceled', 12], ['past_due', 6], ['cancel_at_period_end', 5], ['paused', 2], ['trialing', 3]] as const)
    let periodStart = new Date(start.getTime() + trialDays * DAY)
    const trialEnd = trialDays ? periodStart : null
    let latestInvoiceId: string | null = null
    let cycle = 0
    const endAfterCycles = fate === 'canceled' ? 1 + Math.floor(random() * 3) : Infinity
    if (fate === 'trialing') periodStart = new Date(NOW + Math.floor(random() * trialDays + 1) * DAY)
    while (periodStart.getTime() <= NOW && cycle < endAfterCycles) {
      const next = new Date(periodStart)
      if (monthly) next.setUTCMonth(next.getUTCMonth() + 1)
      else next.setUTCFullYear(next.getUTCFullYear() + 1)
      const isLast = next.getTime() > NOW
      const unpaid = fate === 'past_due' && isLast && cycle > 0
      const invoice = addInvoice({
        at: new Date(periodStart.getTime() - (cycle === 0 ? 0 : 3 * DAY)), amount: row.plan.price, description: `${row.plan.name} — ${monthly ? 'monthly' : 'yearly'} plan`, lines: [lineFor(row)], customer,
        outcome: unpaid ? 'expired' : 'paid', billingReason: cycle === 0 ? 'subscription_create' : 'subscription_cycle', subscriptionId,
      })
      latestInvoiceId = invoice.id
      cycle += 1
      if (isLast) break
      periodStart = next
    }
    const periodEnd = new Date(periodStart)
    if (monthly) periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1)
    else periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1)
    const ended = fate === 'canceled' ? new Date(Math.min(periodStart.getTime(), NOW - DAY)) : null
    const status = fate === 'cancel_at_period_end' ? 'active' : fate === 'canceled' ? 'canceled' : fate
    subscriptionRows.push({
      id: subscriptionId, storeId: store.id, livemode: true, customerId: customer.id, status, priceId: row.price.id, productId: row.product.id, currency: profile.currency, unitAmount: row.plan.price.toFixed(2),
      interval: row.plan.recurring!.interval, currentPeriodStart: fate === 'trialing' ? start : periodStart, currentPeriodEnd: fate === 'trialing' ? new Date(start.getTime() + trialDays * DAY) : periodEnd,
      trialStart: trialDays ? start : null, trialEnd, cancelAtPeriodEnd: fate === 'cancel_at_period_end', canceledAt: fate === 'cancel_at_period_end' ? new Date(NOW - 4 * DAY) : ended,
      cancellationReason: fate === 'canceled' || fate === 'cancel_at_period_end' ? pick(['too_expensive', 'switched_service', 'customer_portal', 'requested']) : '', endedAt: ended,
      pausedAt: fate === 'paused' ? new Date(NOW - 9 * DAY) : null, latestInvoiceId, couponId: random() < 0.08 ? couponIds[2]! : null, graceDays: 3,
      nextActionAt: ['active', 'past_due', 'trialing'].includes(status) ? new Date(periodEnd.getTime() - 3 * DAY) : null, createdAt: start,
    })
  }

  // prepaid balances: a few subscribers top up so renewals are charged automatically
  const balanceRows: Prisma.CustomerBalanceCreateManyInput[] = []
  const balanceTxRows: Prisma.BalanceTransactionCreateManyInput[] = []
  for (const customer of subscribers.filter(() => random() < 0.18)) {
    const topup = pick([50, 100, 200, 250])
    const at = pastDate(60)
    const invoice = addInvoice({ at, amount: topup, description: 'Account balance top-up', lines: [], customer, outcome: 'paid', billingReason: 'topup', kind: 'topup' })
    const spent = Math.min(topup, pick([0, 12, 29, 79]))
    balanceRows.push({ id: newId('balance'), customerId: customer.id, currency: profile.currency, amount: (topup - spent).toFixed(2) })
    balanceTxRows.push({ id: newId('balanceTransaction'), customerId: customer.id, currency: profile.currency, amount: topup.toFixed(2), balanceAfter: topup.toFixed(2), type: 'topup', description: 'Top-up from the billing portal', invoiceId: invoice.id, createdAt: invoice.paidAt })
    if (spent) balanceTxRows.push({ id: newId('balanceTransaction'), customerId: customer.id, currency: profile.currency, amount: (-spent).toFixed(2), balanceAfter: (topup - spent).toFixed(2), type: 'subscription_charge', description: 'Renewal paid from balance', createdAt: new Date(invoice.paidAt.getTime() + 9 * DAY) })
  }

  await db.derivedAddress.createMany({ data: addressRows })
  await db.invoice.createMany({ data: invoiceRows })
  await db.paymentOption.createMany({ data: optionRows })
  await db.payment.createMany({ data: paymentRows })
  await db.checkoutSession.createMany({ data: sessionRows })
  await db.subscription.createMany({ data: subscriptionRows })
  await db.customerBalance.createMany({ data: balanceRows })
  await db.balanceTransaction.createMany({ data: balanceTxRows })
  for (const [linkId, count] of linkCounts) await db.paymentLink.update({ where: { id: linkId }, data: { timesRedeemed: count } })
  for (const [walletId, index] of nextIndex) await db.wallet.update({ where: { id: walletId }, data: { nextIndex: index } })
  await db.store.update({ where: { id: store.id }, data: { invoiceCounter: counter + 3 } })

  // ───── refunds & payouts ─────
  const paidSales = sales.filter(sale => sale.status === 'paid' && sale.customer)
  const refundPlans = ['sent', 'sent', 'sent', 'claimed', 'pending_claim', 'pending_claim', 'canceled'] as const
  const payoutRows: Prisma.PayoutCreateManyInput[] = []
  const refundRows: Prisma.RefundCreateManyInput[] = []
  for (const [index, refundStatus] of refundPlans.entries()) {
    const sale = paidSales[paidSales.length - 1 - index * 9]!
    const def = findAsset(sale.asset)!
    const amount = index % 3 === 0 ? sale.amount : Math.round(sale.amount * 0.5)
    const refundId = newId('refund')
    const createdRefund = new Date(sale.paidAt.getTime() + (1 + index) * DAY)
    const claimed = refundStatus === 'sent' || refundStatus === 'claimed'
    const destination = def.chain === 'tron' ? deriveAddress('tron', 'mainnet', plans[0]!.config as XpubWalletConfig, 900 + index) : ['ethereum', 'base'].includes(def.chain) ? `0x${hex(20)}` : def.chain === 'bitcoin' ? deriveAddress('bitcoin', 'mainnet', plans[1]!.config as XpubWalletConfig, 900 + index) : b58(32)
    let payoutId: string | null = null
    if (claimed) {
      payoutId = newId('payout')
      const rate = priceAt(sale.asset, profile.currency, createdRefund)
      payoutRows.push({
        id: payoutId, storeId: store.id, livemode: true, asset: sale.asset, chain: def.chain, network: 'mainnet', amountAtomic: toAtomic((amount / rate).toFixed(def.decimals), def.decimals).toString(), destination,
        status: refundStatus === 'sent' ? 'sent' : 'pending', source: 'refund', refundId, txid: refundStatus === 'sent' ? (['ethereum', 'base'].includes(def.chain) ? `0x${hex(32)}` : hex(32)) : '',
        approvedById: refundStatus === 'sent' ? owner.id : null, description: `Refund ${refundId}`, sentAt: refundStatus === 'sent' ? new Date(createdRefund.getTime() + DAY) : null, createdAt: new Date(createdRefund.getTime() + 5 * HOUR),
      })
    }
    refundRows.push({
      id: refundId, storeId: store.id, livemode: true, invoiceId: sale.id, amount: fixed(amount, profile.currency), currency: profile.currency, asset: sale.asset, status: refundStatus,
      reason: pick(['requested_by_customer', 'requested_by_customer', 'duplicate']), note: index === 0 ? (profile.currency === 'EUR' ? 'Colis arrivé abîmé, désolé !' : 'Sorry the session did not work out.') : '',
      claimToken: newToken(24), destinationAddress: claimed ? destination : '', claimedAt: claimed ? new Date(createdRefund.getTime() + 4 * HOUR) : null, payoutId, expiresAt: new Date(createdRefund.getTime() + 30 * DAY), createdAt: createdRefund,
    })
  }
  // supplier payouts
  for (const [index, plan] of [
    { status: 'sent', description: profile.currency === 'EUR' ? 'Imprimerie Lumière — facture F-2210' : 'Video editor — September', amount: 840 },
    { status: 'approved', description: profile.currency === 'EUR' ? 'Encadrement — lot de 40 cadres' : 'Community moderator — October', amount: 450 },
    { status: 'pending', description: profile.currency === 'EUR' ? 'Freelance retouche photo' : 'Guest trader fee', amount: 300 },
  ].entries()) {
    const def = findAsset('USDT_TRON')!
    payoutRows.push({
      id: newId('payout'), storeId: store.id, livemode: true, asset: 'USDT_TRON', chain: 'tron', network: 'mainnet', amountAtomic: toAtomic(plan.amount.toFixed(2), def.decimals).toString(),
      destination: deriveAddress('tron', 'mainnet', plans[0]!.config as XpubWalletConfig, 950 + index), status: plan.status, source: 'manual', txid: plan.status === 'sent' ? hex(32) : '',
      approvedById: plan.status === 'pending' ? null : owner.id, description: plan.description, sentAt: plan.status === 'sent' ? new Date(NOW - (12 + index) * DAY) : null, createdAt: new Date(NOW - (14 + index * 4) * DAY),
    })
  }
  await db.payout.createMany({ data: payoutRows })
  await db.refund.createMany({ data: refundRows })

  // SmartSweep: deposits swept to the treasury every week or so
  const evmWallets = wallets.filter(wallet => wallet.kind === 'smartsweep')
  for (const wallet of evmWallets) {
    const swept = addressRows.filter(row => row.walletId === wallet.id && row.status === 'used' && (row.createdAt as Date).getTime() < NOW - 5 * DAY)
    for (let week = 0; week * 10 < swept.length; week++) {
      const batch = swept.slice(week * 10, week * 10 + 10)
      const at = new Date(Math.max(...batch.map(row => (row.createdAt as Date).getTime())) + 2 * DAY)
      await db.sweep.create({ data: { id: newId('sweep'), storeId: store.id, livemode: true, walletId: wallet.id, chain: wallet.chain, network: 'mainnet', addresses: batch.map(row => row.address), tokens: wallet.assets, status: 'confirmed', txid: `0x${hex(32)}`, initiator: week % 3 === 0 ? 'merchant' : 'hot_wallet', createdAt: at } })
      await db.derivedAddress.updateMany({ where: { id: { in: batch.map(row => row.id) } }, data: { sweptAt: at } })
    }
  }

  // ───── developers: keys, webhooks, events, logs ─────
  const keys = [
    { type: 'secret', name: 'Production backend', lastUsed: NOW - 6 * 60_000 },
    { type: 'restricted', name: profile.currency === 'EUR' ? 'Plugin WooCommerce' : 'Discord bot', lastUsed: NOW - 3 * HOUR, scopes: ['payments:read', 'payments:write'] },
    { type: 'publishable', name: 'Website buttons', lastUsed: NOW - 40 * 60_000 },
  ]
  const keyIds: string[] = []
  for (const [index, key] of keys.entries()) {
    const token = `${key.type === 'secret' ? 'sk' : key.type === 'restricted' ? 'rk' : 'pk'}_live_${randomBase62(40)}`
    const id = newId('apiKey')
    keyIds.push(id)
    await db.apiKey.create({ data: { id, storeId: store.id, livemode: true, type: key.type, name: key.name, prefix: `${token.slice(0, 12)}…${token.slice(-4)}`, keyHash: sha256Hex(token), token: key.type === 'publishable' ? token : '', scopes: key.scopes ?? (key.type === 'secret' ? ['*'] : ['checkout:create']), lastUsedAt: new Date(key.lastUsed), createdById: owner.id, createdAt: new Date(createdAt.getTime() + (5 + index * 20) * DAY) } })
  }
  const slug = profile.name.toLowerCase().replace(/[^a-z]/g, '')
  const endpoints = [
    // .example never resolves: the running worker can retry these without reaching anyone
    { url: `https://api.${slug}.example/webhooks/zpay`, description: 'Order fulfilment', events: ['invoice.paid', 'invoice.underpaid', 'checkout.session.completed', 'refund.sent'], failing: false },
    { url: `https://staging.${slug}.example/hooks`, description: 'Staging', events: ['*'], failing: true },
  ]
  const endpointRows = endpoints.map((endpoint, index) => ({ id: newId('webhookEndpoint'), storeId: store.id, livemode: true, url: endpoint.url, description: endpoint.description, enabledEvents: endpoint.events, secret: encrypt(`whsec_${randomBase62(40)}`), failingSince: endpoint.failing ? new Date(NOW - 2 * DAY) : null, createdAt: new Date(createdAt.getTime() + (6 + index * 30) * DAY) }))
  await db.webhookEndpoint.createMany({ data: endpointRows })

  // events from real serializers
  const savedInvoices = await db.invoice.findMany({ where: { storeId: store.id, livemode: true }, orderBy: { createdAt: 'asc' } })
  for (const invoice of savedInvoices) {
    const data = serializeInvoice(invoice)
    event(live, 'invoice.created', data, invoice.createdAt)
    if (invoice.status === 'paid' && invoice.paidAt) {
      event(live, 'invoice.payment_detected', data, new Date(invoice.paidAt.getTime() - 5 * 60_000))
      event(live, 'invoice.paid', data, invoice.paidAt)
    }
    if (invoice.exception === 'underpaid') event(live, 'invoice.underpaid', data, new Date(invoice.createdAt.getTime() + 20 * 60_000))
    if (invoice.exception === 'overpaid') event(live, 'invoice.overpaid', data, invoice.paidAt ?? invoice.createdAt)
    if (invoice.status === 'expired') event(live, 'invoice.expired', data, invoice.expiresAt)
    if (invoice.status === 'canceled') event(live, 'invoice.canceled', data, invoice.canceledAt ?? invoice.createdAt)
  }
  for (const session of await db.checkoutSession.findMany({ where: { storeId: store.id, status: 'complete' } })) event(live, 'checkout.session.completed', serializeCheckoutSession(session), session.completedAt!)
  for (const subscription of await db.subscription.findMany({ where: { storeId: store.id } })) {
    event(live, 'subscription.created', serializeSubscription(subscription), subscription.createdAt)
    if (subscription.status === 'canceled') event(live, 'subscription.canceled', serializeSubscription(subscription), subscription.endedAt!)
    if (subscription.status === 'past_due') event(live, 'subscription.past_due', serializeSubscription(subscription), new Date(NOW - DAY))
  }
  for (const refund of await db.refund.findMany({ where: { storeId: store.id } })) {
    event(live, 'refund.created', serializeRefund(refund), refund.createdAt)
    if (refund.claimedAt) event(live, 'refund.claimed', serializeRefund(refund), refund.claimedAt)
  }
  for (const payout of await db.payout.findMany({ where: { storeId: store.id } })) {
    event(live, 'payout.created', serializePayout(payout), payout.createdAt)
    if (payout.sentAt) event(live, 'payout.sent', serializePayout(payout), payout.sentAt)
  }
  await db.event.createMany({ data: eventRows.filter(row => row.storeId === store.id) })

  // deliveries for the last 30 days: production succeeds, staging fails for 2 days
  const deliveries: Prisma.WebhookDeliveryCreateManyInput[] = []
  for (const row of eventRows.filter(row => row.storeId === store.id && (row.createdAt as Date).getTime() > NOW - 30 * DAY)) {
    for (const [index, endpoint] of endpointRows.entries()) {
      if (!endpoint.enabledEvents.includes('*') && !endpoint.enabledEvents.includes(row.type)) continue
      const failing = index === 1 && (row.createdAt as Date).getTime() > NOW - 2 * DAY
      const at = row.createdAt as Date
      deliveries.push({
        id: newId('webhookDelivery'), endpointId: endpoint.id, eventId: row.id, status: failing ? 'failed' : 'succeeded', attempts: failing ? 4 : 1,
        nextAttemptAt: null, lastAttemptAt: new Date(at.getTime() + 2_000), responseStatus: failing ? 502 : 200,
        responseBody: failing ? '<html><body><h1>502 Bad Gateway</h1></body></html>' : '{"received":true}', durationMs: failing ? 10_000 : 80 + Math.floor(random() * 220), error: failing ? 'HTTP 502' : '', createdAt: at,
      })
    }
  }
  await db.webhookDelivery.createMany({ data: deliveries })

  const paths = ['POST /v1/checkout/sessions', 'GET /v1/invoices', 'GET /v1/invoices/:id', 'POST /v1/invoices', 'GET /v1/customers', 'POST /v1/refunds', 'GET /v1/balance', 'GET /v1/events']
  const logs: Prisma.ApiRequestLogCreateManyInput[] = Array.from({ length: 220 }, () => {
    const [method, path] = pick(paths).split(' ') as [string, string]
    const status = weighted([[200, 86], [201, 6], [400, 4], [401, 1.5], [404, 2], [429, 0.5]] as const)
    return {
      id: newId('requestLog'), storeId: store.id, livemode: true, apiKeyId: method === 'POST' && path.includes('checkout') ? pick(keyIds) : keyIds[0]!, method, path: path.replace(':id', `inv_${randomBase62(24)}`), status, durationMs: 40 + Math.floor(random() * 260),
      ip: `${80 + Math.floor(random() * 100)}.${Math.floor(random() * 255)}.${Math.floor(random() * 255)}.${Math.floor(random() * 255)}`, requestId: `req_${randomBase62(20)}`,
      idempotencyKey: method === 'POST' ? `order_${Math.floor(random() * 90000) + 10000}` : '', error: status >= 400 ? (status === 400 ? 'line_items[0][price] is required' : status === 401 ? 'invalid_api_key' : status === 404 ? 'No such invoice' : 'rate_limited') : '',
      createdAt: new Date(NOW - Math.floor(Math.pow(random(), 1.4) * 9 * DAY)),
    }
  })
  await db.apiRequestLog.createMany({ data: logs })

  // notifications (bell) for the last week, the newest unread
  const recentPaid = savedInvoices.filter(invoice => invoice.status === 'paid' && invoice.paidAt && invoice.paidAt.getTime() > NOW - 7 * DAY).slice(-14)
  await db.notification.createMany({
    data: [
      ...recentPaid.map((invoice, index) => ({ id: newId('notification'), storeId: store.id, livemode: true, type: 'invoice.paid', title: `Payment received · ${invoice.amount.toFixed(2)} ${invoice.currency}`, body: `Invoice ${invoice.number} is paid.`, link: `/dashboard/payments/${invoice.id}`, readAt: index < recentPaid.length - 4 ? invoice.paidAt : null, createdAt: invoice.paidAt! })),
      { id: newId('notification'), storeId: store.id, livemode: true, type: 'refund.claimed', title: 'Refund ready to send', body: 'A customer submitted their address.', link: '/dashboard/refunds', readAt: null, createdAt: new Date(NOW - 5 * HOUR) },
    ],
  })
  await db.notificationChannel.createMany({
    data: [
      { id: newId('channel'), storeId: store.id, type: 'email', name: 'Finance', config: { to: `finance@${slug}.example` }, events: ['invoice.paid', 'refund.claimed', 'payout.created'], createdAt },
    ],
  })
  const audit = [
    ['wallet.created', 'wallet', wallets[0]!.id, 120], ['wallet.created', 'wallet', wallets[1]!.id, 119], ['api_key.created', 'api_key', keyIds[0]!, 118], ['webhook_endpoint.created', 'webhook_endpoint', endpointRows[0]!.id, 116],
    ['store.settings_updated', 'store', store.id, 70], ['membership.invited', 'membership', '', 2], ['payout.approved', 'payout', payoutRows[0]?.id ?? '', 12], ['sweep.submitted', 'sweep', '', 3],
  ] as const
  await db.auditLog.createMany({ data: audit.map(([action, targetType, targetId, days], index) => ({ id: newId('audit'), storeId: store.id, userId: users[index % 2]!.id, action, targetType, targetId, ip: '82.64.12.41', createdAt: new Date(NOW - days * DAY) })) })

  // test mode: a couple of simulated payments so the test dashboard is not empty
  const testInvoiceId = newId('invoice')
  const testAt = new Date(NOW - 2 * DAY)
  const testDest = allocate('USDT_TRON', testInvoiceId, testAt, true, false)
  await db.derivedAddress.create({ data: addressRows[addressRows.length - 1]! })
  await db.invoice.create({ data: { id: testInvoiceId, storeId: store.id, livemode: false, number: `TEST-${String(counter + 1).padStart(6, '0')}`, status: 'paid', currency: profile.currency, amount: testPrice.unitAmount!, amountPaid: testPrice.unitAmount!, amountConfirmed: testPrice.unitAmount!, description: testProduct.name, customerEmail: 'test.buyer@example.com', expiresAt: new Date(testAt.getTime() + HOUR), monitoringUntil: new Date(testAt.getTime() + DAY), paidAt: new Date(testAt.getTime() + 3 * 60_000), createdAt: testAt } })
  await db.payment.create({ data: { id: newId('payment'), storeId: store.id, livemode: false, invoiceId: testInvoiceId, asset: 'USDT_TRON', chain: 'tron', network: 'testnet', txid: `sim_${randomBase62(40)}`, toAddress: testDest.address, fromAddress: 'simulator', amountAtomic: toAtomic(Number(testPrice.unitAmount).toFixed(2), 6).toString(), amountFiat: testPrice.unitAmount!, rate: '1', confirmations: 1, requiredConfirmations: 1, status: 'confirmed', detectedBy: 'simulator', simulated: true, detectedAt: testAt, confirmedAt: testAt } })
  await db.store.update({ where: { id: store.id }, data: { invoiceCounter: counter + 3 } })

  return { store, invoices: savedInvoices.length, subscriptions: subscriptionRows.length, customers: customers.length, links: links.map(link => link.slug) }
}

async function main() {
  const mnemonic = loadMnemonic()
  await cleanup()
  const passwordHash = await hashPassword(PASSWORD)
  const users = []
  for (const [index, user] of USERS.entries()) {
    const created = await db.user.create({ data: { id: newId('user'), email: user.email, name: user.name, passwordHash, locale: 'fr', isServerAdmin: index === 0, createdAt: new Date(NOW - (130 - index * 6) * DAY) } })
    users.push({ id: created.id, role: user.role })
  }
  const results = []
  for (const profile of PROFILES) results.push(await seedStore(profile, users, mnemonic))
  console.log('\nseed-demo: done')
  for (const result of results) console.log(`  ${result.store.name.padEnd(16)} ${result.invoices} invoices · ${result.subscriptions} subscriptions · ${result.customers} customers · links /l/${result.links.join(', /l/')}`)
  console.log('\n  XMR checkouts need the demo wallet-rpc: pnpm dev:monero')
  console.log(`\n  Login: ${USERS.map(user => `${user.email} (${user.role})`).join(', ')} — password ${PASSWORD}\n`)
}

main()
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => db.$disconnect())

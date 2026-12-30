import { z } from 'zod'

/** Store-level checkout & payment defaults (Store.settings JSON). */
export const storeSettingsSchema = z.object({
  /** minutes the customer has to pay (invoice lifetime) */
  invoiceExpirationMinutes: z.number().int().min(5).max(60 * 24 * 30).default(60),
  /** minutes a crypto quote keeps its exchange rate */
  rateLockMinutes: z.number().int().min(1).max(240).default(15),
  /** minutes after expiration during which late payments are still credited */
  monitoringMinutes: z.number().int().min(0).max(60 * 24 * 30).default(60 * 24),
  /** accepted underpayment, in basis points (50 = 0.5 %) */
  underpaymentToleranceBps: z.number().int().min(0).max(5_000).default(50),
  /** what to do with an overpayment */
  overpaymentPolicy: z.enum(['credit_balance', 'refund', 'keep']).default('credit_balance'),
  /** confirmations override per chain id */
  confirmations: z.record(z.string(), z.number().int().min(0).max(1000)).default({}),
  /** merchant margin applied to exchange rates (SHKeeper-style fee) */
  rateSpreadPercent: z.number().min(0).max(25).default(0),
  /** manual prices per crypto symbol, in the store currency */
  manualRates: z.record(z.string(), z.string()).default({}),
  /** asset codes the checkout shows (empty = every enabled wallet asset) */
  enabledAssets: z.array(z.string()).default([]),
  /** default checkout locale ("auto" follows the browser) */
  defaultLocale: z.string().default('auto'),
  /** require an email on every checkout */
  requireEmail: z.boolean().default(true),
  /** send customer receipts */
  sendReceipts: z.boolean().default(true),
  /** reuse derived addresses that never received funds (UTXO gap-limit friendly) */
  recycleAddresses: z.boolean().default(true),
  /** subscriptions */
  renewalLeadDays: z.number().int().min(0).max(30).default(3),
  subscriptionGraceDays: z.number().int().min(0).max(60).default(3),
  /** refunds: days a claim link stays valid */
  refundClaimDays: z.number().int().min(1).max(365).default(30),
  /** show "Powered by ZPay" on the checkout */
  showPoweredBy: z.boolean().default(true),
})

export type StoreSettings = z.infer<typeof storeSettingsSchema>

export const parseStoreSettings = (value: unknown): StoreSettings => {
  const result = storeSettingsSchema.safeParse(value ?? {})
  return result.success ? result.data : storeSettingsSchema.parse({})
}

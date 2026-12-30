'use client'

import { Coins, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { AssetIcon, ExplorerLink, symbolOf } from '@/components/shared/crypto'
import { EmptyState, formatMoney, formatRelative, InfoBanner, PageHeader, Section, StatusBadge } from '@/components/shared/page'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

export default function BalancesPage() {
  const { store } = useDashboard()
  const balances = api.treasury.balances.useQuery()
  const recent = api.payments.recentPayments.useQuery({ limit: 20 }, { refetchInterval: 15_000 })
  const rates = api.treasury.rates.useQuery()
  const currency = store?.defaultCurrency ?? 'USD'
  const usdRate = Number(rates.data?.find(rate => rate.id === `USD/${currency}`)?.rate ?? (currency === 'USD' ? 1 : 0))
  const priceOf = (asset: string) => {
    const symbol = symbolOf(asset)
    const usd = Number(rates.data?.find(rate => rate.id === `${symbol}/USD`)?.rate ?? 0)
    return usd * usdRate
  }
  return (
    <>
      <PageHeader title="Balances" description="Crypto received by your wallets. ZPay is non-custodial: funds are already in your wallets (or in SmartSweep deposit addresses until swept)." />
      <InfoBanner dismissKey="balances-noncustodial" icon={<Coins />}>
        Nothing to withdraw: there is no ZPay balance. Use <Link href="/dashboard/wallets" className="font-semibold text-primary">Wallets</Link> to sweep SmartSweep deposits and <Link href="/dashboard/payouts" className="font-semibold text-primary">Payouts</Link> to track outgoing transfers.
      </InfoBanner>
      <Section title="Received by asset">
        {balances.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : !balances.data?.length ? (
          <EmptyState icon={<Coins />} title="No confirmed payment yet" description="Balances appear once a payment reaches its confirmations." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead className="text-right">Paid out</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">Unconfirmed</TableHead>
                <TableHead className="text-right">Value ({currency})</TableHead>
                <TableHead className="text-right">Payments</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {balances.data.map(row => (
                <TableRow key={`${row.asset}-${row.chain}`}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <AssetIcon symbol={symbolOf(row.asset)} chain={row.chain} size={24} />
                      <span>
                        <span className="block font-semibold text-ink">{symbolOf(row.asset)}</span>
                        <span className="block text-caption text-subdued">{row.chain}</span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.received}</TableCell>
                  <TableCell className="text-right tabular-nums text-copy">{row.paidOut}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{row.net}</TableCell>
                  <TableCell className="text-right tabular-nums text-subdued">{row.pending}</TableCell>
                  <TableCell className="text-right tabular-nums">{priceOf(row.asset) ? formatMoney(Number(row.net) * priceOf(row.asset), currency) : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums text-copy">{row.payments}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
      <Section title="Recent on-chain activity">
        {!recent.data?.length ? (
          <div className="text-body text-subdued">No transaction yet.</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Transaction</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead className="text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.data.map(payment => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <span className="flex items-center gap-2 font-semibold tabular-nums">
                      <AssetIcon symbol={symbolOf(payment.asset)} chain={payment.chain} size={20} />
                      {payment.amount} {symbolOf(payment.asset)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="payment" status={payment.status} />
                  </TableCell>
                  <TableCell className="max-w-[240px] truncate">
                    <ExplorerLink href={payment.explorer_url}>
                      <span className="font-ui-mono text-caption">{payment.txid.slice(0, 18)}…</span>
                    </ExplorerLink>
                  </TableCell>
                  <TableCell>
                    {payment.invoice ? (
                      <Link href={`/dashboard/payments/${payment.invoice}`} className="inline-flex items-center gap-1 font-medium text-primary">
                        View <ExternalLink className="h-3 w-3" />
                      </Link>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="text-right text-secondary-text">{formatRelative(payment.detected_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
      <Section title="Exchange rates" description="Median of CoinGecko, Coinbase, Kraken and Binance, refreshed every minute. Fiat via the ECB.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {(rates.data ?? [])
            .filter(rate => rate.id.endsWith('/USD') && ['BTC', 'ETH', 'SOL', 'TRX', 'USDT', 'USDC', 'LTC', 'BNB', 'XMR', 'TON', 'XRP', 'DOGE'].includes(rate.id.split('/')[0]!))
            .map(rate => (
              <div key={rate.id} className="flex items-center gap-2 rounded-lg bg-white p-3 shadow-[0_0_0_1px_var(--border)]">
                <AssetIcon symbol={rate.id.split('/')[0]!} size={22} />
                <span className="min-w-0">
                  <span className="block text-caption text-subdued">{rate.id.split('/')[0]}</span>
                  <span className="block font-semibold tabular-nums text-ink">{formatMoney(Number(rate.rate) * usdRate, currency)}</span>
                </span>
              </div>
            ))}
        </div>
      </Section>
    </>
  )
}

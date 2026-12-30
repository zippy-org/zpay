/** How each receive strategy is explained to merchants (list badges, detail headers). */
export const WALLET_KINDS: Record<string, { label: string; description: string }> = {
  xpub: { label: 'Extended public key', description: 'A fresh address per payment, derived from your xpub. Funds land directly in your wallet.' },
  smartsweep: { label: 'SmartSweep', description: 'A deterministic deposit contract per payment, swept to your address in one transaction. No key on the server.' },
  memo: { label: 'Single address + memo', description: 'One address; payments are matched by memo, tag or reference.' },
  lightning: { label: 'Lightning node', description: 'Invoices issued by your own Lightning node (LND, Core Lightning or LNbits).' },
  monero: { label: 'Monero wallet RPC', description: 'Subaddresses created by your own view-only monero-wallet-rpc.' },
}

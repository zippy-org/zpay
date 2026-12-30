'use client'

import { HDKey } from '@scure/bip32'
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { AlertTriangle, Eye, EyeOff, KeyRound, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CopyButton } from '@/components/shared/crypto'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

/** BIP44/49/84 account paths per chain (mainnet / testnet coin types). */
const ACCOUNT_PATHS: Record<string, { mainnet: string; testnet: string; wallets: string }> = {
  bitcoin: { mainnet: "m/84'/0'/0'", testnet: "m/84'/1'/0'", wallets: 'Sparrow, Electrum, BlueWallet, Ledger, Trezor' },
  litecoin: { mainnet: "m/84'/2'/0'", testnet: "m/84'/1'/0'", wallets: 'Electrum-LTC, Trezor, Exodus' },
  dogecoin: { mainnet: "m/44'/3'/0'", testnet: "m/44'/1'/0'", wallets: 'Trezor, Exodus, Coinomi' },
  'bitcoin-cash': { mainnet: "m/44'/145'/0'", testnet: "m/44'/1'/0'", wallets: 'Electron Cash, Trezor' },
  dash: { mainnet: "m/44'/5'/0'", testnet: "m/44'/1'/0'", wallets: 'Dash Electrum, Trezor' },
  zcash: { mainnet: "m/44'/133'/0'", testnet: "m/44'/1'/0'", wallets: 'Trezor, Zingo (transparent)' },
  tron: { mainnet: "m/44'/195'/0'", testnet: "m/44'/195'/0'", wallets: 'TronLink, Trust Wallet, Ledger' },
  ethereum: { mainnet: "m/44'/60'/0'", testnet: "m/44'/60'/0'", wallets: 'MetaMask, Rabby, Trust Wallet, Ledger' },
}
export const accountPathFor = (chain: string, livemode: boolean) => {
  const entry = ACCOUNT_PATHS[chain] ?? ACCOUNT_PATHS.ethereum!
  return livemode ? entry.mainnet : entry.testnet
}
export const compatibleWallets = (chain: string) => (ACCOUNT_PATHS[chain] ?? ACCOUNT_PATHS.ethereum!).wallets

/**
 * Generates a recovery phrase IN THE BROWSER and hands only the account xpub to
 * the form. The phrase is never sent to the ZPay server.
 */
export const SeedGenerator = ({ chain, livemode, onXpub }: { chain: string; livemode: boolean; onXpub: (xpub: string) => void }) => {
  const [mnemonic, setMnemonic] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [importMode, setImportMode] = useState(false)
  const [imported, setImported] = useState('')
  const path = accountPathFor(chain, livemode)

  useEffect(() => setMnemonic(generateMnemonic(wordlist, 128)), [])

  const phrase = importMode ? imported.trim().toLowerCase().replace(/\s+/g, ' ') : mnemonic
  const valid = phrase ? validateMnemonic(phrase, wordlist) : false
  const xpub = useMemo(() => (valid ? HDKey.fromMasterSeed(mnemonicToSeedSync(phrase)).derive(path).publicExtendedKey : ''), [phrase, valid, path])

  useEffect(() => {
    if (xpub && (saved || importMode)) onXpub(xpub)
  }, [xpub, saved, importMode, onXpub])

  return (
    <div className="rounded-lg bg-surface-subdued p-4">
      <div className="mb-3 flex items-start gap-2">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="text-body text-copy">
          <div className="font-semibold text-ink">{importMode ? 'Derive from an existing recovery phrase' : 'New wallet, generated on this device'}</div>
          The 12 words stay in this browser tab: ZPay only receives the public key ({path}). Import the words into {compatibleWallets(chain)} to spend the funds.
        </div>
      </div>
      {importMode ? (
        <textarea
          value={imported}
          onChange={event => setImported(event.target.value)}
          rows={3}
          spellCheck={false}
          placeholder="word1 word2 … word12"
          className="w-full rounded-md bg-white p-2.5 font-ui-mono text-body shadow-[0_0_0_1px_var(--input)] outline-none focus:shadow-[0_0_0_1px_var(--primary),0_0_0_4px_rgba(0,121,208,0.22)]"
        />
      ) : (
        <>
          <div className="relative rounded-md bg-white p-3 shadow-[0_0_0_1px_var(--border)]">
            <ol className={`grid grid-cols-3 gap-x-3 gap-y-1.5 font-ui-mono text-body ${revealed ? '' : 'select-none blur-sm'}`}>
              {mnemonic.split(' ').map((word, index) => (
                <li key={`${word}-${index}`} className="flex gap-1.5">
                  <span className="w-5 text-right text-subdued">{index + 1}.</span>
                  <span className="text-ink">{word}</span>
                </li>
              ))}
            </ol>
            {!revealed && (
              <button type="button" onClick={() => setRevealed(true)} className="absolute inset-0 flex items-center justify-center gap-1.5 text-body font-semibold text-primary">
                <Eye className="h-4 w-4" /> Reveal recovery phrase
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {revealed && <CopyButton value={mnemonic} label="Copy recovery phrase" />}
            {revealed && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setRevealed(false)}>
                <EyeOff /> Hide
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setMnemonic(generateMnemonic(wordlist, 128))
                setSaved(false)
              }}
            >
              <RefreshCw /> New phrase
            </Button>
          </div>
          <label className="mt-3 flex items-start gap-2 rounded-md border border-status-warning-border bg-status-warning-bg p-2.5 text-caption text-status-warning-fg">
            <Checkbox checked={saved} onCheckedChange={checked => setSaved(Boolean(checked))} className="mt-0.5" />
            <span>
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />I wrote these 12 words down offline. Whoever has them controls the funds; ZPay cannot recover them.
            </span>
          </label>
        </>
      )}
      <button type="button" className="mt-3 text-caption font-semibold text-primary hover:text-primary-hover" onClick={() => setImportMode(mode => !mode)}>
        {importMode ? 'Generate a new phrase instead' : 'I already have a recovery phrase'}
      </button>
      {importMode && imported && !valid && <div className="mt-1 text-caption text-destructive">This is not a valid 12/24-word BIP39 phrase.</div>}
    </div>
  )
}

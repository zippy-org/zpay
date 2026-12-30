/** Maintenance: checks every registry token on-chain (symbol/decimals). Run: pnpm tsx scripts/verify-tokens.mts */
import { ASSETS, getChain } from '../src/assets'
import { createPublicClient, http, erc20Abi } from 'viem'

const results: string[] = []
for (const asset of ASSETS.filter(a => !a.native)) {
  const chain = getChain(asset.chain)
  for (const [network, contract] of Object.entries(asset.contract ?? {})) {
    const endpoint = chain.networks[network as 'mainnet'].endpoints[0]!
    try {
      if (chain.family === 'evm') {
        const client = createPublicClient({ transport: http(endpoint, { timeout: 15000 }) })
        const [symbol, decimals] = await Promise.all([
          client.readContract({ address: contract as `0x${string}`, abi: erc20Abi, functionName: 'symbol' }),
          client.readContract({ address: contract as `0x${string}`, abi: erc20Abi, functionName: 'decimals' }),
        ])
        results.push(`${decimals === asset.decimals ? 'OK ' : 'BAD'} ${asset.code} ${network} symbol=${symbol} decimals=${decimals} (expected ${asset.decimals})`)
      } else if (chain.family === 'solana') {
        const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenSupply', params: [contract] }) }).then(r => r.json())
        const decimals = r.result?.value?.decimals
        results.push(`${decimals === asset.decimals ? 'OK ' : 'BAD'} ${asset.code} ${network} decimals=${decimals} ${r.error ? JSON.stringify(r.error) : ''}`)
      } else if (chain.family === 'tron') {
        const r = await fetch(`${endpoint}/wallet/triggerconstantcontract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ owner_address: contract, contract_address: contract, function_selector: 'decimals()', visible: true }) }).then(r => r.json())
        const decimals = parseInt(r.constant_result?.[0] ?? 'ff', 16)
        results.push(`${decimals === asset.decimals ? 'OK ' : 'BAD'} ${asset.code} ${network} decimals=${decimals}`)
      } else if (chain.family === 'ton') {
        const r = await fetch(`${endpoint}/jetton/masters?address=${contract}&limit=1`).then(r => r.json())
        const meta = r.jetton_masters?.[0]
        results.push(`${meta ? 'OK ' : 'BAD'} ${asset.code} ${network} jetton=${meta?.jetton_content?.symbol ?? JSON.stringify(r).slice(0, 120)}`)
      } else if (chain.family === 'xrp') {
        const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'gateway_balances', params: [{ account: contract, ledger_index: 'validated' }] }) }).then(r => r.json())
        const obligations = r.result?.obligations ?? {}
        results.push(`${obligations[asset.currencyCode!] ? 'OK ' : 'BAD'} ${asset.code} ${network} obligations=${Object.keys(obligations).join(',')}`)
      } else if (chain.family === 'stellar') {
        const r = await fetch(`${endpoint}/assets?asset_code=${asset.currencyCode}&asset_issuer=${contract}`).then(r => r.json())
        results.push(`${r._embedded?.records?.length ? 'OK ' : 'BAD'} ${asset.code} ${network} records=${r._embedded?.records?.length}`)
      }
    } catch (error) {
      results.push(`ERR ${asset.code} ${network} ${(error as Error).message.slice(0, 140)}`)
    }
  }
}
console.log(results.join('\n'))

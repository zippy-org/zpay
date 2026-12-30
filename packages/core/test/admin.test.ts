import { afterAll, describe, expect, it } from 'vitest'
import { db } from '@zpay/db'
import { admin, getEndpointOverrides } from '../src'

const actor = { userId: 'usr_test_admin', isServerAdmin: true }
let saved: { rpc: unknown; smtp: unknown } = { rpc: null, smtp: null }

describe('server admin secrets', () => {
  it('encrypts RPC provider keys and SMTP credentials at rest, keeping them when left empty', async () => {
    saved = { rpc: (await db.serverSetting.findUnique({ where: { key: 'rpc' } }))?.value ?? null, smtp: (await db.serverSetting.findUnique({ where: { key: 'smtp' } }))?.value ?? null }

    await admin.setChainEndpoint(actor, 'ton', 'testnet', { url: 'https://testnet.toncenter.com/api/v2', apiKey: 'provider-secret-123' })
    const raw = JSON.stringify((await db.serverSetting.findUniqueOrThrow({ where: { key: 'rpc' } })).value)
    expect(raw).not.toContain('provider-secret-123')
    expect((await getEndpointOverrides())['ton:testnet']?.apiKey).toBe('provider-secret-123')
    // editing the URL without a new key keeps the key
    await admin.setChainEndpoint(actor, 'ton', 'testnet', { url: 'https://testnet.toncenter.com/api/v2/' })
    expect((await getEndpointOverrides())['ton:testnet']?.apiKey).toBe('provider-secret-123')

    await admin.setSmtpSettings(actor, { url: 'smtps://user:mail-pass@smtp.example.com:465', from: 'ZPay <pay@example.com>' })
    expect(JSON.stringify((await db.serverSetting.findUniqueOrThrow({ where: { key: 'smtp' } })).value)).not.toContain('mail-pass')
    await admin.setSmtpSettings(actor, { url: '', from: 'Payments <pay@example.com>' })
    expect((await admin.getSmtpSettings(actor)).configured).toBe(true)
    await expect(admin.setSmtpSettings({ userId: 'x', isServerAdmin: false }, { url: '', from: '' })).rejects.toThrow(/administrators/)
  })
})

afterAll(async () => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === null) await db.serverSetting.deleteMany({ where: { key } })
    else await db.serverSetting.update({ where: { key }, data: { value: value as object } })
  }
})

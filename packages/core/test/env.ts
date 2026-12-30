process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://zpay:zpay@localhost:5434/zpay_test'
process.env.WEBHOOK_ALLOW_PRIVATE = '1'
process.env.RPC_ETHEREUM_TESTNET = process.env.ANVIL_URL ?? 'http://127.0.0.1:8545'
process.env.ZPAY_PUBLIC_URL = 'http://localhost:3000'

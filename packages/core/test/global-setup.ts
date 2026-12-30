import { execSync } from 'node:child_process'

/** Non-destructive schema sync of the test database; tests isolate themselves with fresh stores. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://zpay:zpay@localhost:5434/zpay_test'
  execSync('pnpm prisma db push --skip-generate', { cwd: new URL('../../db', import.meta.url).pathname, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' })
}

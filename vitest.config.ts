import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // `server-only` throws outside a server bundle; tests that import server modules get an empty stand-in.
  resolve: { alias: { 'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'), '@': path.resolve(__dirname, 'src') } },
  // tests/live talks to a real venue and runs only through vitest.live.config.ts (pnpm verify:pacifica).
  test: { include: ['tests/**/*.test.ts'], exclude: ['tests/live/**', 'node_modules/**'], environment: 'node', setupFiles: ['tests/setup.ts'] },
})

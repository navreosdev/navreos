import path from 'node:path'
import { defineConfig } from 'vitest/config'

/** Checks that talk to a live venue; run on purpose with `pnpm verify:pacifica`, never as part of `pnpm test`. */
export default defineConfig({
  resolve: { alias: { 'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'), '@': path.resolve(__dirname, 'src') } },
  test: { include: ['tests/live/**/*.live.test.ts'], environment: 'node', testTimeout: 60_000, hookTimeout: 60_000, fileParallelism: false },
})

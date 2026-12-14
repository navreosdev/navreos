import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const config = [
  ...nextVitals,
  ...nextTs,
  {
    files: ['scripts/**/*.mjs'],
    rules: { '@typescript-eslint/no-unused-expressions': 'off' },
  },
  {
    ignores: ['.next/**', '.next-*/**', 'node_modules/**', 'shots/**', 'shots-*/**', 'next-env.d.ts', 'public/**', 'brand/**', '.navreos/**'],
  },
]
export default config

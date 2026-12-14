// Tests never read the shell's configuration: a key in the environment must not change what a unit test sees.
for (const key of ['ANTHROPIC_API_KEY', 'COINGECKO_API_KEY', 'SOLANA_RPC_URL', 'NAVREOS_AI_GATEWAY', 'NAVREOS_AI_MODEL', 'VERCEL', 'VERCEL_OIDC_TOKEN', 'NEXT_PUBLIC_NAVREOS_EXECUTION']) delete process.env[key]

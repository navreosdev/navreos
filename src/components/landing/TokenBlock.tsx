import { ExternalLink } from 'lucide-react'
import Link from 'next/link'

import { SOLANA } from '@/config/site'
import { CA_SOON, explorerTokenUrl, formatSupply, LINKS, TOKEN, tokenState, tokenTicker, xHandle } from '@/config/token'
import { formatStamp } from '@/lib/format'

import { XLogo } from '../layout/XLogo'
import { CopyAddress } from './CopyAddress'

/**
 * The project's token, said once and plainly. Before an address is published the block says "CA: Soon" and
 * nothing else; after `pnpm token:ca <mint>` it prints the address and the facts read from the chain.
 */
export function TokenBlock() {
  const state = tokenState()
  if (state === 'none') return null
  const ticker = tokenTicker() as string
  return (
    <section id="token" className="relative overflow-hidden border-b border-line" data-testid="token-block" data-state={state}>
      <div className="grid-bg absolute inset-0 opacity-30" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-12">
        <div>
          <div className="label" data-reveal>
            § 07 · TOKEN
          </div>
          <h2 className="display mt-3 text-[clamp(2.4rem,6vw,4.4rem)] leading-none text-ph glow" data-reveal="wipe" data-testid="token-ticker">
            {ticker}
          </h2>
          <p className="mt-4 max-w-md text-sm text-dim" data-reveal>
            The {TOKEN.name ?? 'NavreOS'} token on {SOLANA.network === 'devnet' ? 'Solana devnet' : 'Solana'}. {state === 'soon' ? `The contract address is not published yet. When it is, it appears here, read from the chain${LINKS.x ? `, and is announced on ${xHandle(LINKS.x) ?? 'X'} at the same time` : ''}.` : 'The address below is the one this site publishes; everything next to it was read from the chain, not typed.'}
          </p>
          <p className="mt-3 max-w-md text-[0.68rem] leading-relaxed text-mute" data-reveal data-delay="100">
            {state === 'soon'
              ? `Until an address appears on this page, no address circulating under the name ${ticker} is ours. Nothing about supply, allocation or utility is claimed before the mint exists on chain.`
              : 'Nothing about allocation, taxes or utility is claimed on this page; the chain does not say it, so this site does not either. Verify the address on the explorer before you trade.'}
          </p>
        </div>
        <div className="frame window-in self-start" data-reveal data-delay="150">
          <div className="frame-head">
            <b>TKN</b>
            <span>token record</span>
            <span className="ml-auto normal-case tracking-normal">
              <span className={state === 'live' ? 'tag tag-ph' : 'tag tag-amber'} data-testid="token-ca">
                {state === 'live' ? 'CA PUBLISHED' : CA_SOON}
              </span>
            </span>
          </div>
          <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2 p-3 text-[0.7rem]">
            <dt className="text-mute">ticker</dt>
            <dd className="text-ink">{ticker}</dd>
            <dt className="text-mute">network</dt>
            <dd className="text-ink">Solana mainnet</dd>
            {LINKS.x && (
              <>
                <dt className="text-mute">official X</dt>
                <dd className="min-w-0">
                  <a href={LINKS.x} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-ph hover:underline" data-testid="token-x">
                    <XLogo size={10} />
                    {xHandle(LINKS.x) ?? LINKS.x}
                  </a>
                  <span className="text-mute"> · the only account that speaks for this token</span>
                </dd>
              </>
            )}
            <dt className="text-mute">contract address</dt>
            <dd className="min-w-0">
              {TOKEN.address ? (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="num break-all text-ph" data-testid="token-address">
                    {TOKEN.address}
                  </code>
                  <CopyAddress value={TOKEN.address} />
                  <a href={explorerTokenUrl(TOKEN.address)} target="_blank" rel="noreferrer" className="tag hover:text-ph">
                    solscan <ExternalLink size={10} />
                  </a>
                </div>
              ) : (
                <span className="text-amber" data-testid="token-address">
                  {CA_SOON}
                </span>
              )}
            </dd>
            {state === 'live' && TOKEN.tokenProgram && (
              <>
                <dt className="text-mute">program</dt>
                <dd className="text-ink">{TOKEN.tokenProgram === 'token-2022' ? 'Token-2022' : 'SPL Token'}</dd>
              </>
            )}
            {state === 'live' && TOKEN.decimals !== null && TOKEN.supplyRaw && (
              <>
                <dt className="text-mute">supply</dt>
                <dd className="num text-ink">
                  {formatSupply(TOKEN.supplyRaw, TOKEN.decimals)} <span className="text-mute">· {TOKEN.decimals} decimals</span>
                </dd>
              </>
            )}
            {state === 'live' && (
              <>
                <dt className="text-mute">mint authority</dt>
                <dd className="num break-all text-ink">{TOKEN.mintAuthority ?? 'none (fixed supply)'}</dd>
                <dt className="text-mute">freeze authority</dt>
                <dd className="num break-all text-ink">{TOKEN.freezeAuthority ?? 'none'}</dd>
              </>
            )}
            {state === 'live' && TOKEN.tradeUrl && (
              <>
                <dt className="text-mute">trade</dt>
                <dd>
                  <a href={TOKEN.tradeUrl} target="_blank" rel="noreferrer" className="text-ph hover:underline">
                    {new URL(TOKEN.tradeUrl).host}
                  </a>
                </dd>
              </>
            )}
            <dt className="text-mute">record</dt>
            <dd className="text-dim">
              {TOKEN.updatedAt ? `read from the chain ${formatStamp(TOKEN.updatedAt)}` : 'no address recorded'} ·{' '}
              <Link href="/docs#token" className="text-ph hover:underline">
                how this record is kept
              </Link>
            </dd>
          </dl>
        </div>
      </div>
    </section>
  )
}

// Checks, publishes to production, then reads the live site back.
//
//   pnpm ship                 types, lint, unit tests, lockfile, production publish, live read-back
//   SKIP_CHECK=1 pnpm ship    publish without running the local checks again
//   pnpm ship --verify        publish nothing: read the live site back
//   pnpm ship --flow          after the read-back, also run the browser journey against the live site
//
// The publish is the Vercel CLI in this folder (team scope below), uploading the working tree; Vercel builds it.
// Nothing here writes an environment variable or a secret. Run it only when the user has asked to publish.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const SCOPE = 'flow3515'
const args = process.argv.slice(2)

// Child processes must not inherit this machine's development configuration.
const env = { ...process.env }
for (const key of Object.keys(env)) if (/^NEXT_PUBLIC_/.test(key) || /^NAVREOS_/.test(key) || key === 'SOLANA_RPC_URL' || key === 'ANTHROPIC_API_KEY' || key === 'BLOB_READ_WRITE_TOKEN') delete env[key]

function run(command, label, extraEnv = {}) {
  console.log(`\n== ${label}`)
  const result = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true, env: { ...env, ...extraEnv } })
  if (result.status !== 0) {
    console.error(`\n${label} failed (exit ${result.status}). Nothing further was done.`)
    process.exit(result.status ?? 1)
  }
}

if (!args.includes('--verify')) {
  if (process.env.SKIP_CHECK !== '1') run('pnpm check', 'checks (types, lint, unit tests)')
  run('pnpm install --frozen-lockfile --offline', 'the lockfile matches package.json')
  run(`vercel deploy --prod --yes --scope ${SCOPE}`, 'production publish')
}

// ---- where the project lives: the pinned site address, else a custom domain, else the vercel.app alias
const link = path.join(root, '.vercel', 'project.json')
if (!existsSync(link)) {
  console.error('This folder is not linked to a Vercel project yet.')
  process.exit(1)
}
const project = JSON.parse(readFileSync(link, 'utf8'))
const auth = JSON.parse(readFileSync(path.join(process.env.APPDATA ?? '', 'xdg.data', 'com.vercel.cli', 'auth.json'), 'utf8'))
const api = async (p) => (await fetch(`https://api.vercel.com${p}${p.includes('?') ? '&' : '?'}teamId=${project.orgId}`, { headers: { authorization: `Bearer ${auth.token}` }, signal: AbortSignal.timeout(20_000) })).json()
const info = await api(`/v9/projects/${project.projectId}`)
const domains = ((await api(`/v9/projects/${project.projectId}/domains`)).domains ?? []).filter((d) => !d.redirect)
const custom = domains.find((d) => !d.name.endsWith('.vercel.app'))
const alias = domains.find((d) => d.name.endsWith('.vercel.app')) ?? { name: (info.targets?.production?.alias ?? []).sort((a, b) => a.length - b.length)[0] }
const pinned = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')).build?.env?.NEXT_PUBLIC_SITE_URL ?? null
let host = pinned ? new URL(pinned).host : (custom?.name ?? alias?.name)
if (!host) {
  console.error('The project has no production address yet.')
  process.exit(1)
}
console.log(`\nproject ${info.name} · framework ${info.framework} · domains: ${domains.map((d) => d.name).join(', ') || 'none listed'}`)

// A domain whose nameservers are not at Vercel yet does not resolve: read the alias back instead and say so.
const resolves = async (h) => {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${h}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(10_000) })
    const j = await r.json()
    return Array.isArray(j.Answer) && j.Answer.length > 0
  } catch {
    return true
  }
}
let viaAlias = false
if (!(await resolves(host))) {
  console.log(`\nnote  ${host} does not resolve yet (its nameservers must point at Vercel, then DNS takes up to an hour); reading ${alias.name} back instead`)
  host = alias.name
  viaAlias = true
}
const site = `https://${host}`

// ---- read the live site back. Each address is asked once: a fast poller looks like an attack to the host.
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const get = (p, init = {}) => fetch(`${site}${p}`, { signal: AbortSignal.timeout(45_000), redirect: 'manual', ...init, headers: { 'cache-control': 'no-cache', ...(init.headers ?? {}) } })
console.log(`\n== reading ${site} back`)
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  ${detail}` : ''}`)
}
try {
  const tokenRecord = JSON.parse(readFileSync(path.join(root, 'config', 'token.json'), 'utf8'))
  const tokenWanted = typeof tokenRecord.address === 'string' ? 'live' : tokenRecord.announce === true ? 'soon' : 'none'
  const links = JSON.parse(readFileSync(path.join(root, 'config', 'links.json'), 'utf8'))
  const xLink = typeof links.x === 'string' && /^https:\/\/\S+$/.test(links.x) ? links.x : null
  let page = null
  let html = ''
  for (let attempt = 0; attempt < 16; attempt += 1) {
    if (attempt) await wait(5000)
    page = await get(`/?t=${Date.now()}`).catch(() => null)
    // the alias redirects pages to the domain once pinned; follow that one hop by hand
    if (page && page.status === 308 && viaAlias) {
      const target = page.headers.get('location') ?? ''
      check('the vercel.app alias forwards pages to the project domain', target.startsWith(pinned ?? 'https://'), target)
      const deployments = await api(`/v6/deployments?projectId=${project.projectId}&target=production&limit=1`)
      const dep = deployments.deployments?.[0]
      if (dep?.url) {
        const r = await fetch(`https://${dep.url}/?t=${Date.now()}`, { redirect: 'manual', signal: AbortSignal.timeout(45_000) }).catch(() => null)
        if (r && r.status === 200) {
          page = r
          html = await r.text()
          break
        }
        console.log(`  note  the deployment address answers ${r?.status ?? 'nothing'} (SSO protection shows a 302); reading what the alias serves for /api instead`)
      }
      html = ''
      break
    }
    html = page ? await page.text().catch(() => '') : ''
    const served = /data-testid="token-block"[^>]*data-state="(none|soon|live)"/.exec(html)?.[1] ?? /data-state="(none|soon|live)"[^>]*data-testid="token-block"/.exec(html)?.[1] ?? 'none'
    if (page?.ok && served === tokenWanted) break
    if (attempt === 15) console.log(`  note  after 75 s the page still serves token state ${served}, wanted ${tokenWanted}`)
  }
  const text = html.replace(/<[^>]+>/g, ' ')
  if (page?.headers.get('x-vercel-mitigated')) console.log(`  note  the host is challenging this client (${page.headers.get('x-vercel-mitigated')}); open the site in a browser instead`)
  if (html) {
    check('the landing page answers', /NAVREOS/.test(text) && /DECODE THE NARRATIVE/.test(text), `HTTP ${page?.status}`)
    check('the page metadata carries the pinned address', pinned ? html.includes(pinned) : html.includes(site), /property="og:url" content="([^"]+)"/.exec(html)?.[1] ?? '')
    const state = /data-testid="token-block"[^>]*data-state="(none|soon|live)"/.exec(html)?.[1] ?? 'none'
    const flat = text.replace(/\s+/g, ' ')
    if (tokenWanted === 'live') check(`the token block shows $${tokenRecord.symbol} with the published address`, state === 'live' && flat.includes(tokenRecord.address), `state ${state}`)
    else if (tokenWanted === 'soon') check(`the token block shows $${tokenRecord.symbol} as CA: Soon and no address`, state === 'soon' && flat.includes('CA: Soon') && !/[1-9A-HJ-NP-Za-km-z]{43,44}pump/.test(html), `state ${state}`)
    else check('no token block on the page', state === 'none' && !/CA: Soon/.test(text), `state ${state}`)
    check('no proxy label is left on the page', !/PROXY/.test(text))
    if (xLink) check('the page links the official X account and names it in the metadata', (html.match(new RegExp(`href="${xLink.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g')) ?? []).length >= 2 && /name="twitter:site" content="@[A-Za-z0-9_]{1,15}"/.test(html), `${(html.match(new RegExp(`href="${xLink.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g')) ?? []).length} links`)
  } else console.log('  note  the page HTML could not be read from this address; the API checks below still run')
  const apiBase = viaAlias ? `https://${alias.name}` : site
  const getApi = (p, init) => fetch(`${apiBase}${p}`, { signal: AbortSignal.timeout(45_000), redirect: 'manual', ...init })
  for (const p of ['/brand/logo-96.png', '/terminal', '/docs']) {
    const r = await get(p)
    check(`${p} answers`, r.status === 200, `HTTP ${r.status}`)
  }
  const missing = await get('/nothing-here')
  check('an unknown page is a 404, not a 200 or a 500', missing.status === 404, `HTTP ${missing.status}`)
  const missingApi = await getApi('/api/nothing', { method: 'POST' })
  check('an unknown /api address is a JSON 404', missingApi.status === 404 && /json/.test(missingApi.headers.get('content-type') ?? ''), `HTTP ${missingApi.status}`)

  // live readings
  const health = await getApi('/api/health')
  const h = await health.json().catch(() => ({}))
  check('/api/health answers for NAVREOS', health.status === 200 && h.name === 'NAVREOS', `HTTP ${health.status}`)
  check('the agent runs on a model path (gateway or key)', h.ai?.engine === 'gateway' || h.ai?.engine === 'anthropic', h.ai?.label ?? '')
  check('the signal history is in the Blob store', h.signals?.backend === 'blob', h.signals?.label ?? '')
  check('the LIVE Pacifica adapter is offered', h.execution?.liveAvailable === true, h.execution?.venue ?? '')
  check(`the token record on the server says ${tokenWanted}`, h.token?.state === tokenWanted, JSON.stringify(h.token ?? {}))
  const tvl = (h.data?.sources ?? []).find((s) => s.id === 'tvl')
  check('value locked (DefiLlama) is read, not sampled', !!tvl && (tvl.state === 'live' || tvl.state === 'stale'), tvl ? `${tvl.state} · ${tvl.note ?? ''}` : 'no tvl source')
  check('market data is live, not the sample', h.data?.sample === false, `sample ${h.data?.sample}`)
  const snapshot = await getApi('/api/snapshot')
  const s = await snapshot.json().catch(() => ({}))
  check('/api/snapshot scores the narratives', snapshot.status === 200 && Array.isArray(s.narratives) && s.narratives.length >= 12, `${s.narratives?.length} narratives · data as of ${s.dataAsOf ? new Date(s.dataAsOf).toISOString() : '?'}`)
  const measured = (s.narratives ?? []).filter((n) => n.components?.some((c) => c.key === 'flow' && c.value !== null)).length
  check('capital flow is measured for the baskets with value locked', measured >= 3, `${measured} of ${s.narratives?.length} narratives`)
  const perps = await getApi('/api/perps')
  const p = await perps.json().catch(() => ({}))
  check('/api/perps reads the venue', perps.status === 200 && Array.isArray(p.markets) && p.markets.length >= 10, `${p.markets?.length} markets`)
  const agent = await getApi('/api/agent')
  const a = await agent.json().catch(() => ({}))
  check('/api/agent reports the engine and the spend ledger', agent.status === 200 && typeof a.engine === 'string', `${a.engine} · spent today ${a.spentTodayUsd ?? 'unreadable'} / cap ${a.dailyCapUsd}`)
  const cc = health.headers.get('cache-control') ?? ''
  check('live routes are not cached by a browser', !/max-age=[1-9]/.test(cc), cc)

  if (pinned && !viaAlias) {
    for (const d of domains.filter((x) => x.name.endsWith('.vercel.app'))) {
      const forwarded = await fetch(`https://${d.name}/?t=${Date.now()}`, { redirect: 'manual', signal: AbortSignal.timeout(45_000) }).catch(() => null)
      check(`${d.name} forwards to the project's own domain`, forwarded?.status === 308 && (forwarded.headers.get('location') ?? '').startsWith(site), `HTTP ${forwarded?.status} -> ${forwarded?.headers.get('location') ?? ''}`)
    }
    const apex = custom && custom.name.startsWith('www.') ? custom.name.slice(4) : null
    if (apex) {
      const r = await fetch(`https://${apex}/?t=${Date.now()}`, { redirect: 'manual', signal: AbortSignal.timeout(45_000) }).catch(() => null)
      check(`${apex} forwards to www`, r?.status === 308 && (r.headers.get('location') ?? '').startsWith(site), `HTTP ${r?.status} -> ${r?.headers.get('location') ?? ''}`)
    }
  }
} catch (e) {
  check('the live site can be read', false, e instanceof Error ? e.message : String(e))
}
console.log(failed === 0 ? `\nlive: ${pinned ?? site}${viaAlias ? ` (read back through ${site} while the domain's nameservers propagate)` : ''}` : `\n${failed} check(s) failed on ${site}`)
if (failed > 0) process.exit(1)
if (args.includes('--flow')) run('node scripts/flow.mjs', `browser journey on ${site}`, { FLOW_BASE: site, FLOW_PORT: process.env.FLOW_PORT ?? '23013', FLOW_OUT: 'shots/flow-live' })

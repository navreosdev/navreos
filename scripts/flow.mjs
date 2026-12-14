// A browser journey through NAVREOS: boot, token block, command palette, radar, compare, forge, paper order,
// the LIVE Pacifica adapter with a stub wallet (review, decline, venue refusal; no request leaves), agent, settings.
//   node scripts/flow.mjs            (dev server on 38400; FLOW_BASE / FLOW_PORT to change; FLOW_LIVE=0 skips the live checks)
import { generateKeyPairSync, sign } from 'node:crypto'
import fs from 'node:fs'

import { openChrome, wait } from './lib/cdp.mjs'
import { stubWalletSource } from './lib/stub-wallet.mjs'

const BASE = process.env.FLOW_BASE || 'http://localhost:38400'
// horizontal overflow of the page or of the workspace scroll container (its overflow-x is hidden, so the document alone says nothing)
const OVERFLOW = `(() => { const m = document.getElementById('workspace'); return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, m ? m.scrollWidth - m.clientWidth : 0) })()`
const PORT = Number(process.env.FLOW_PORT || 23012)
const OUT = process.env.FLOW_OUT || 'shots/flow'
/** A public Pacifica account with history, viewed read-only through the stub wallet (no key is involved). */
const LIVE_ACCOUNT = process.env.FLOW_LIVE_ACCOUNT || '97YdQ2n6HaMsjF6BLUwKFJ3dTd4izkvLALWNcqS3k7Sb'
const tokenRecord = JSON.parse(fs.readFileSync(new URL('../config/token.json', import.meta.url), 'utf8'))
const tokenWanted = typeof tokenRecord.address === 'string' ? 'live' : tokenRecord.announce === true ? 'soon' : 'none'
const links = JSON.parse(fs.readFileSync(new URL('../config/links.json', import.meta.url), 'utf8'))
const xLink = typeof links.x === 'string' && /^https:\/\/\S+$/.test(links.x) ? links.x : null
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  · ${detail}` : ''}`)
}
/** Waits for a page expression, coerced to a boolean inside the page (a DOM element does not serialise). */
const until = (chrome, expr, timeout) => chrome.until(`!!(${expr})`, timeout)
const q = (testid) => `[data-testid="${testid}"]`
const text = (chrome, testid) => chrome.evaluate(`document.querySelector(${JSON.stringify(q(testid))})?.innerText ?? ''`)
const count = (chrome, testid) => chrome.evaluate(`document.querySelectorAll(${JSON.stringify(q(testid))}).length`)
const setValue = (chrome, selector, value, event = 'input') =>
  chrome.evaluate(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true })); return el.value })()`,
  )

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const chrome = await openChrome({ port: PORT, gpu: true })
  try {
    await chrome.viewport({ width: 1440, height: 900, dpr: 1 })

    // 1 · boot sequence, then skip
    await chrome.goto(BASE + '/docs', 300)
    await chrome.evaluate('localStorage.clear(); sessionStorage.clear(); 1')
    await chrome.goto(BASE + '/', 800)
    check('boot sequence shows on a first visit', await until(chrome, `document.querySelector('${q('boot')}') !== null`, 30000))
    await wait(2500)
    await chrome.screenshot(`${OUT}/01-boot.png`)
    await chrome.click(q('boot-skip'))
    check('skip removes the boot and shows the hero', await until(chrome, `!document.querySelector('${q('boot')}') && document.querySelector('${q('hero-terminal')}')`, 5000))
    check('the boot does not replay on a reload', await (async () => { await chrome.goto(BASE + '/', 800); await wait(600); return !(await chrome.evaluate(`!!document.querySelector('${q('boot')}')`)) })())
    check('the hero status block prints the live counts', /NARRATIVES/.test(await text(chrome, 'hero-status')) && /\d/.test(await text(chrome, 'hero-status')), (await text(chrome, 'hero-status')).replace(/\n/g, ' ').slice(0, 60))
    if (tokenWanted === 'none') check('no token block when no token is announced', (await count(chrome, 'token-block')) === 0)
    else {
      const tokenText = await text(chrome, 'token-block')
      const state = await chrome.evaluate(`document.querySelector('${q('token-block')}')?.dataset.state ?? ''`)
      check(`the token block shows $${tokenRecord.symbol} as ${tokenWanted === 'soon' ? 'CA: Soon' : 'a published address'}`, state === tokenWanted && tokenText.includes(`$${tokenRecord.symbol}`) && (tokenWanted === 'soon' ? /CA: Soon/.test(tokenText) && !/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(await text(chrome, 'token-address')) : tokenText.includes(tokenRecord.address)), `state ${state}`)
    }
    if (xLink) {
      const hrefs = await chrome.evaluate(`JSON.stringify([...document.querySelectorAll('${q('nav-x')}, ${q('footer-x')}, ${q('token-x')}')].map((a) => a.href + ' ' + a.target + ' ' + a.rel))`)
      const list = JSON.parse(hrefs)
      check('the nav, footer and token record link the official X account in a new tab', list.length === (tokenWanted === 'none' ? 2 : 3) && list.every((h) => h === `${xLink} _blank noreferrer`), `${list.length} links`)
      check('the X handle is printed next to the mark', /@[A-Za-z0-9_]{1,15}/.test(await text(chrome, 'footer-x')), await text(chrome, 'footer-x'))
    } else check('no X link when none is published', (await count(chrome, 'footer-x')) === 0)

    // 2 · command palette (part of the OS shell)
    await chrome.goto(BASE + '/terminal', 800)
    await until(chrome, `document.querySelector('${q('overview')}')`, 20000)
    await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '/', code: 'Slash', text: '/' })
    await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '/', code: 'Slash' })
    check('"/" opens the command palette', await until(chrome, `document.activeElement === document.querySelector('${q('cmd-input')}')`, 3000))
    await chrome.type(q('cmd-input'), '/radar')
    await chrome.key('Enter')
    check('"/radar" navigates to the radar', await until(chrome, `location.pathname === '/radar' && document.querySelectorAll('${q('narrative-row')}').length >= 12`, 20000), `${await count(chrome, 'narrative-row')} rows`)
    await chrome.screenshot(`${OUT}/02-radar.png`)

    // 3 · radar filters, detail
    const accel = Number((await chrome.evaluate(`document.querySelector('${q('filter-ACCELERATING')}')?.innerText.replace(/\\D/g, '')`)) || 0)
    await chrome.click(q('filter-ACCELERATING'))
    await wait(400)
    check('a classification filter narrows the table', (await count(chrome, 'narrative-row')) === accel, `${accel} accelerating`)
    await chrome.click(q('filter-ALL'))
    await until(chrome, `document.querySelectorAll('${q('narrative-row')}').length >= 12`, 5000)
    await chrome.evaluate(`document.querySelector('${q('narrative-row')} a').click()`)
    check('a row opens the narrative detail', await until(chrome, `/^\\/radar\\/[a-z-]+$/.test(location.pathname) && document.querySelector('${q('detail-score')}')`, 20000), await chrome.evaluate('location.pathname'))
    const score = Number.parseFloat(await text(chrome, 'detail-score'))
    check('the detail prints a 0–100 score', score >= 0 && score <= 100, String(score))
    check('the transparency table and formula are present', (await count(chrome, 'score-breakdown')) === 1 && /=/.test(await text(chrome, 'score-formula')))
    check('the asset table lists the basket', (await chrome.evaluate(`document.querySelectorAll('${q('asset-table')} tbody tr').length`)) >= 3)
    await chrome.screenshot(`${OUT}/03-detail.png`)

    // 4 · compare
    await chrome.goto(BASE + '/radar/compare?ids=defi,memecoins', 800)
    check('compare shows two columns', await until(chrome, `document.querySelectorAll('${q('compare-table')} thead th').length === 3`, 20000))
    await chrome.click(q('pick-ai-agents'))
    check('picking a third narrative adds a column', await until(chrome, `document.querySelectorAll('${q('compare-table')} thead th').length === 4 && location.search.includes('ai-agents')`, 5000), await chrome.evaluate('location.search'))
    await chrome.screenshot(`${OUT}/04-compare.png`)

    // 5 · index forge: narrative → backtest → save
    await chrome.goto(BASE + '/forge', 800)
    await until(chrome, `document.querySelector('${q('forge-narrative')} option[value="ai-agents"]')`, 20000)
    await setValue(chrome, q('forge-narrative'), 'ai-agents', 'change')
    check('choosing a narrative fills the basket', await until(chrome, `/ADD ASSETS · (\\d+)\\//.test(document.querySelector('${q('forge')}').innerText) && !/· 0\\//.test(document.querySelector('${q('forge')}').innerText)`, 5000))
    await chrome.click(q('forge-run'))
    check('the backtest renders a series and stats', await until(chrome, `document.querySelector('${q('backtest')}') && /return|drawdown/i.test(document.querySelector('${q('backtest')}').innerText)`, 60000))
    await chrome.click(q('forge-save'))
    check('saving adds the index to the library', await until(chrome, `/SAVED INDICES · 1/.test(document.querySelector('${q('forge')}').innerText)`, 5000))
    await chrome.screenshot(`${OUT}/05-forge.png`)

    // 5b · index markets: explorer, search, detail, collateral ticket, paper position, close, methodology
    await chrome.goto(BASE + '/markets', 800)
    check('the index explorer lists the fourteen basket perpetuals', await until(chrome, `document.querySelectorAll('${q('index-row')}').length === 14`, 60000), `${await count(chrome, 'index-row')} rows`)
    check('every index prints a mark', await until(chrome, `[...document.querySelectorAll('${q('index-row')}')].every((r) => /\\d/.test(r.children[2].innerText))`, 60000))
    await chrome.type(q('index-search'), 'privacy')
    check('search narrows the list', await until(chrome, `document.querySelectorAll('${q('index-row')}').length === 1 && document.querySelector('${q('index-row')}').dataset.market === 'privacy'`, 5000))
    await chrome.click(q('index-star-privacy'))
    check('starring an index marks the row', await until(chrome, `document.querySelector('${q('index-star-privacy')}').getAttribute('aria-pressed') === 'true'`, 3000))
    await chrome.screenshot(`${OUT}/05b-index-markets.png`)
    await chrome.goto(BASE + '/markets/ai-agents', 800)
    check('the AI AGENTS detail shows its head figures', await until(chrome, `document.querySelector('${q('index-head')}') && /AIAGENTS-PERP/.test(document.querySelector('${q('index-head')}').innerText) && /\\d/.test(document.querySelector('${q('index-stats-strip')}').innerText)`, 60000))
    check('index candles draw', await until(chrome, `document.querySelector('${q('candle-chart')} canvas') && /\\d+ candles/.test(document.querySelector('${q('index-candle-note')}')?.innerText ?? '') && !/^0 candles/.test(document.querySelector('${q('index-candle-note')}')?.innerText ?? '')`, 60000), (await text(chrome, 'index-candle-note')).slice(0, 90))
    check('the composition lists ten constituents with a price source', await until(chrome, `document.querySelectorAll('[data-testid^="index-constituent-"]').length === 10 && /PACIFICA|COINGECKO|SAMPLE/.test(document.querySelector('${q('index-composition')}').innerText)`, 10000))
    check('the rebalance history is recorded', await until(chrome, `document.querySelectorAll('${q('index-rebalance')}').length >= 1`, 10000), `${await count(chrome, 'index-rebalance')} events`)
    check('the venue adapter is offered and marked unavailable', (await count(chrome, 'index-adapter-venue')) === 1)
    await chrome.click(q('index-adapter-venue'))
    check('choosing the venue adapter explains that no venue lists the basket', await until(chrome, `document.querySelector('${q('index-venue-unavailable')}')`, 3000))
    await chrome.click(q('index-adapter-paper'))
    await chrome.type(q('index-collateral'), '2')
    check('too little collateral is rejected before submit', await until(chrome, `document.querySelector('${q('index-rejection')}')`, 3000), (await text(chrome, 'index-rejection')).slice(0, 80))
    await chrome.type(q('index-collateral'), '500')
    check('the ticket derives size, entry and liquidation from collateral and leverage', await until(chrome, `/AIAGENTS/.test(document.querySelector('${q('index-size')}').innerText) && /\\d/.test(document.querySelector('${q('index-liq')}').innerText) && !document.querySelector('${q('index-rejection')}')`, 5000))
    await chrome.click(q('index-submit'))
    check('a paper index order fills', await until(chrome, `document.querySelector('${q('index-result')}') && /filled/i.test(document.querySelector('${q('index-result')}').innerText)`, 5000), (await text(chrome, 'index-result')).slice(0, 90))
    check('the position appears in the index account with a margin ratio', await until(chrome, `document.querySelector('${q('index-position-AIAGENTS-PERP')}') && /%/.test(document.querySelector('${q('index-position-AIAGENTS-PERP')}').innerText)`, 5000))
    await chrome.screenshot(`${OUT}/05c-index-position.png`)
    await chrome.click(q('index-close-AIAGENTS-PERP'))
    check('closing removes the index position', await until(chrome, `!document.querySelector('${q('index-position-AIAGENTS-PERP')}')`, 5000))
    await chrome.goto(BASE + '/methodology', 800)
    check('the methodology page publishes every index and the live freshness table', await until(chrome, `document.querySelectorAll('[data-testid^="methodology-"]').length >= 14 && document.querySelectorAll('${q('methodology-live')} tbody tr').length === 14`, 60000))
    await chrome.goto(BASE + '/markets?m=SOL', 800)
    check('the old terminal address redirects to /perps', await until(chrome, `location.pathname === '/perps' && location.search === '?m=SOL'`, 10000), await chrome.evaluate('location.pathname + location.search'))

    // 6 · perp terminal: paper order, close
    await chrome.goto(BASE + '/perps?m=SOL', 800)
    check('candles draw for SOL', await until(chrome, `document.querySelector('${q('candle-chart')} canvas')`, 30000))
    check('market stats show a mark', await until(chrome, `/MARK/.test(document.querySelector('${q('market-stats')}').innerText) && /\\d/.test(document.querySelector('${q('market-stats')}').innerText)`, 30000))
    check('the ticket is labelled paper trading', /PAPER/i.test(await text(chrome, 'order-ticket')))
    await chrome.type(q('size-input'), '0.01')
    check('a size under the minimum notional is rejected before submit', await until(chrome, `document.querySelector('${q('ticket-rejection')}')`, 3000), (await text(chrome, 'ticket-rejection')).slice(0, 80))
    await chrome.type(q('size-input'), '2')
    check('the figures show notional, margin and liquidation', await until(chrome, `/notional/.test(document.querySelector('${q('ticket-figures')}').innerText) && /\\d/.test(document.querySelector('${q('liq-price')}').innerText)`, 5000))
    await chrome.click(q('submit-paper'))
    check('a paper market order fills', await until(chrome, `document.querySelector('${q('ticket-result')}') && /fill/i.test(document.querySelector('${q('ticket-result')}').innerText)`, 5000), (await text(chrome, 'ticket-result')).slice(0, 90))
    check('the position appears in the account panel', await until(chrome, `document.querySelector('${q('close-SOL')}')`, 5000))
    await chrome.screenshot(`${OUT}/06-position.png`)
    await chrome.click(q('close-SOL'))
    check('closing removes the position and records history', await until(chrome, `!document.querySelector('${q('close-SOL')}')`, 5000))
    await chrome.click(q('acct-tab-history'))
    check('history lists the fills', await until(chrome, `document.querySelectorAll('${q('account-panel')} tbody tr').length >= 2`, 3000))

    // 6b · LIVE adapter: a stub wallet holding a public Pacifica account; review, decline, the venue's refusal
    const liveOffered = (await count(chrome, 'mode-live')) === 1
    if (process.env.FLOW_LIVE !== '0') check('the ticket offers the LIVE adapter next to paper', liveOffered, liveOffered ? '' : 'build with NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica')
    if (liveOffered && process.env.FLOW_LIVE !== '0') {
      const signer = generateKeyPairSync('ed25519')
      const intercepted = []
      await chrome.send('Runtime.addBinding', { name: '__navSignMessage' })
      chrome.on('Runtime.bindingCalled', ({ name, payload }) => {
        if (name !== '__navSignMessage') return
        const { id, message } = JSON.parse(payload)
        const signature = sign(null, Buffer.from(message, 'base64'), signer.privateKey)
        chrome.evaluate(`window.__navSignResolve(${JSON.stringify(id)}, ${JSON.stringify(Buffer.from(signature).toString('base64'))})`).catch(() => {})
      })
      // nothing reaches the venue from this journey: the POST is answered here with the venue's own words
      chrome.on('Fetch.requestPaused', ({ requestId, request }) => {
        if (request.method === 'OPTIONS') {
          chrome.send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [{ name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: 'content-type' }, { name: 'access-control-allow-methods', value: 'POST, OPTIONS' }] }).catch(() => {})
          return
        }
        intercepted.push(request)
        const body = JSON.stringify({ success: false, error: 'Invalid account. Account must have registered with platform by completing their first deposit', code: 403 })
        chrome.send('Fetch.fulfillRequest', { requestId, responseCode: 403, responseHeaders: [{ name: 'content-type', value: 'application/json' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(body).toString('base64') }).catch(() => {})
      })
      await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: stubWalletSource({ address: LIVE_ACCOUNT, mode: 'reject' }) })
      await chrome.goto(BASE + '/perps?m=SOL', 800)
      await until(chrome, `document.querySelector('${q('mode-live')}')`, 20000)
      await chrome.click(q('mode-live'))
      check('LIVE shows the Pacifica account of the connected wallet', await until(chrome, `document.querySelector('${q('account-panel')}')?.dataset.status === 'live' && !document.querySelector('${q('live-need-wallet')}')`, 40000), (await text(chrome, 'live-equity')).replace(/\n/g, ' ').slice(0, 70))
      check('the account equity is the venue’s figure', /\d/.test(await text(chrome, 'live-equity')))
      check('the positions table is the venue’s', (await chrome.evaluate(`document.querySelectorAll('${q('live-positions')} tbody tr').length`)) >= 1)
      await chrome.click(q('acct-tab-fills'))
      check('fills are read from the venue', await until(chrome, `document.querySelectorAll('${q('live-fills')} tbody tr').length >= 1 && !/reading/.test(document.querySelector('${q('live-fills')}').innerText)`, 40000))
      await chrome.click(q('acct-tab-account'))
      check('the balance sheet prints available-to-spend and the fee tier', await until(chrome, `/available to spend/i.test(document.querySelector('${q('live-balance')}')?.innerText ?? '') && /taker/.test(document.querySelector('${q('live-balance')}')?.innerText ?? '')`, 5000))
      await chrome.type(q('size-input'), '0.2')
      check('the live ticket estimates fill, fee and margin from the venue account', await until(chrome, `/\\d/.test(document.querySelector('${q('live-available')}')?.innerText ?? '') && !document.querySelector('${q('submit-live')}').disabled`, 15000), (await text(chrome, 'ticket-rejection')).slice(0, 90))
      await chrome.click(q('submit-live'))
      check('the review prints the exact canonical text the wallet will sign', await until(chrome, `(() => { const el = document.querySelector('${q('live-message')}'); if (!el) return false; try { const m = JSON.parse(el.innerText); return Object.keys(m).join() === 'data,expiry_window,timestamp,type' && m.type === 'create_market_order' && m.data.symbol === 'SOL' && m.data.amount === '0.20' && m.expiry_window === 30000 } catch { return false } })()`, 10000))
      await chrome.screenshot(`${OUT}/06b-live-review.png`)
      await chrome.click(q('live-sign'))
      check('a declined signature sends nothing and says so', await until(chrome, `/declined/.test(document.querySelector('${q('live-review')}')?.innerText ?? '') && window.__navStub.messageRequests === 1`, 10000))
      await chrome.send('Fetch.enable', { patterns: [{ urlPattern: '*api.pacifica.fi/api/v1/orders/*', requestStage: 'Request' }] })
      await chrome.evaluate(`window.__navStub.mode = 'binding'; 1`)
      await chrome.click(q('live-sign'))
      check('a signed request is posted and the venue’s refusal is printed verbatim', await until(chrome, `/Invalid account/.test(document.querySelector('${q('live-review')}')?.innerText ?? '')`, 15000), (await text(chrome, 'live-review')).split('\n').find((l) => /refused/.test(l)) ?? '')
      await chrome.send('Fetch.disable')
      const posted = intercepted[0]?.postData ? JSON.parse(intercepted[0].postData) : null
      check('the posted body carries the account, a base58 signature and the signed fields', !!posted && posted.account === LIVE_ACCOUNT && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(posted.signature ?? '') && posted.symbol === 'SOL' && posted.amount === '0.20' && typeof posted.timestamp === 'number', intercepted[0] ? `${intercepted[0].method} ${intercepted[0].url}` : 'nothing intercepted')
      await chrome.key('Escape')
      await chrome.click(q('mode-paper'))
      check('switching back to PAPER restores the virtual account', await until(chrome, `document.querySelector('${q('account-panel')}')?.dataset.mode === 'paper'`, 5000))
    }

    // 7 · agent
    await chrome.goto(BASE + '/agent', 800)
    await until(chrome, `document.querySelector('${q('agent-input')}')`, 20000)
    await chrome.type(q('agent-input'), 'compare defi and memecoins')
    await chrome.click(q('agent-send'))
    // limited mode answers with its fixed comparison; a model path answers freely, tagged with its engine
    check('the agent answers a comparison with a data stamp', await until(chrome, `(() => { const t = document.querySelector('${q('agent-log')}').innerText; return /DATA AS OF/.test(t) && (/Comparing DEFI vs MEMECOINS/.test(t) || /\\b(GATEWAY|ANTHROPIC)\\b/.test(t)) })()`, 90000), (await text(chrome, 'agent-log')).replace(/\n/g, ' ').slice(0, 160))
    await chrome.screenshot(`${OUT}/07-agent.png`)

    // 8 · settings: weights travel through the URL
    await chrome.goto(BASE + '/settings', 800)
    await until(chrome, `document.querySelector('${q('weight-momentum')}')`, 20000)
    await setValue(chrome, q('weight-momentum'), '40')
    check('a weight change shows the raw sum and the renormalised share', await until(chrome, `/SUM 115/.test(document.querySelector('${q('settings')}').innerText) && document.querySelector('${q('weight-momentum')}').value === '40'`, 3000))
    await chrome.goto(BASE + '/radar', 800)
    check('the radar scores with the changed weights', await until(chrome, `/w=40/.test(performance.getEntriesByType('resource').map((r) => r.name).join(' '))`, 20000))
    await chrome.goto(BASE + '/settings', 800)
    await until(chrome, `document.querySelector('${q('weights-reset')}')`, 20000)
    await chrome.click(q('weights-reset'))
    check('reset returns the defaults', await until(chrome, `document.querySelector('${q('weight-momentum')}').value === '25'`, 3000))
    await chrome.click(q('crt-toggle'))
    check('the CRT toggle removes the overlay class', await until(chrome, `!document.body.classList.contains('crt')`, 3000))
    await chrome.click(q('crt-toggle'))

    // 9 · watchlist and the help command
    await chrome.goto(BASE + '/watchlist', 800)
    check('the watchlist shows the default markets', await until(chrome, `document.querySelectorAll('${q('watch-table')} tbody tr').length === 4`, 20000))
    check('the starred index appears in the watchlist', await until(chrome, `document.querySelectorAll('${q('index-favorites-table')} tbody tr').length === 1`, 20000))
    await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '/', code: 'Slash', text: '/' })
    await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '/', code: 'Slash' })
    await until(chrome, `document.activeElement === document.querySelector('${q('cmd-input')}')`, 3000)
    await chrome.type(q('cmd-input'), '/help')
    await chrome.key('Enter')
    check('"/help" opens the command docs', await until(chrome, `location.pathname === '/docs' && location.hash === '#commands'`, 10000))

    // 10 · phone: the shell collapses, no horizontal overflow
    await chrome.viewport({ width: 390, height: 844, dpr: 1, mobile: true })
    await chrome.goto(BASE + '/terminal', 800)
    await wait(1500)
    const overflow = await chrome.evaluate(OVERFLOW)
    check('the terminal has no horizontal overflow on a phone', overflow === 0, `${overflow}px`)
    await chrome.screenshot(`${OUT}/08-phone.png`)
    await chrome.goto(BASE + '/markets', 800)
    await until(chrome, `document.querySelectorAll('${q('index-row')}').length === 14`, 60000)
    const overflowIdx = await chrome.evaluate(OVERFLOW)
    check('the index explorer has no horizontal overflow on a phone', overflowIdx === 0, `${overflowIdx}px`)
    await chrome.goto(BASE + '/markets/ai-agents', 800)
    await until(chrome, `document.querySelector('${q('index-head')}') && document.querySelector('${q('candle-chart')} canvas')`, 60000)
    await wait(800)
    const overflowDetail = await chrome.evaluate(OVERFLOW)
    check('the index detail has no horizontal overflow on a phone', overflowDetail === 0, `${overflowDetail}px`)
    await chrome.screenshot(`${OUT}/08b-phone-index.png`)

    // the live check answers the intercepted order POST with the venue's 403 on purpose; Chrome logs that as a resource failure
    const errors = chrome.relevantErrors().filter((e) => !/403 \(Forbidden\) https:\/\/api\.pacifica\.fi\/api\/v1\/orders\//.test(e))
    check('no console errors across the journey', errors.length === 0, errors.join(' | ').slice(0, 600))
  } finally {
    await chrome.close()
  }
  const failed = results.filter((r) => !r.ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  return failed ? 1 : 0
}

process.exitCode = await main()

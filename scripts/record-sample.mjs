// Records the labelled sample dataset the site falls back to when a provider cannot be read:
//   node scripts/record-sample.mjs
// Raw payloads are stored as the providers return them, with the time they were recorded, under
// src/data/sample/. The scoring code runs the same way on a sample as on a live read.
import fs from 'node:fs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const KEY = process.env.COINGECKO_API_KEY || ''
const CG = 'https://api.coingecko.com/api/v3'
let last = 0
async function cg(path) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const gap = 3000 - (Date.now() - last)
    if (gap > 0) await sleep(gap)
    last = Date.now()
    const res = await fetch(`${CG}${path}`, { headers: { accept: 'application/json', 'user-agent': 'navreos-sample', ...(KEY ? { 'x-cg-demo-api-key': KEY } : {}) } })
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') || 60) * 1000
      console.log(`  429, waiting ${wait / 1000}s`)
      await sleep(wait + 1000)
      continue
    }
    if (!res.ok) throw new Error(`${path} answered ${res.status}`)
    return res.json()
  }
  throw new Error('rate limited five times')
}

const narratives = JSON.parse(fs.readFileSync('src/config/narratives.json', 'utf8')).narratives
const ids = [...new Set(narratives.flatMap((n) => n.assets.map((a) => a.id)))]
console.log(`universe: ${ids.length} assets`)
const recordedAt = new Date().toISOString()
fs.mkdirSync('src/data/sample', { recursive: true })
const write = (name, data) => {
  fs.writeFileSync(`src/data/sample/${name}.json`, JSON.stringify({ recordedAt, note: 'SAMPLE DATA recorded from the public API at recordedAt. Shown only when the live provider cannot be read, and labelled as such.', ...data }))
  console.log(`wrote ${name}.json`)
}

const HISTORY_ONLY = process.argv.includes('--history-only')
if (!HISTORY_ONLY) {
const markets = []
for (let i = 0; i < ids.length; i += 250) markets.push(...(await cg(`/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 250).join(',')}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d`)))
write('markets', { data: markets })
write('categories', { data: await cg('/coins/categories?order=market_cap_desc') })
write('trending', { data: await cg('/search/trending') })

const info = await fetch('https://api.pacifica.fi/api/v1/info').then((r) => r.json())
const prices = await fetch('https://api.pacifica.fi/api/v1/info/prices').then((r) => r.json())
write('perps', { data: { info: info.data, prices: prices.data } })
}

const history = {}
for (let i = 0; i < ids.length; i += 5) {
  const keys = ids.slice(i, i + 5).map((id) => `coingecko:${id}`).join(',')
  const res = await fetch(`https://coins.llama.fi/chart/${keys}?span=90&period=1d`)
  if (!res.ok) throw new Error(`llama ${res.status} for ${keys}: ${(await res.text()).slice(0, 200)}`)
  const j = await res.json()
  for (const [k, v] of Object.entries(j.coins)) history[k.replace(/^coingecko:/, '')] = v.prices.map((p) => ({ t: p.timestamp, p: p.price }))
  await sleep(400)
}
write('history', { days: 90, data: history })
console.log('sample recorded', recordedAt)

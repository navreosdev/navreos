// Photographs the running site in headless Chrome, walking down the page in viewport-sized steps.
//   SHOT_WIDTHS="1440,390" SHOT_PAGES="/,/terminal" node scripts/shot.mjs
import fs from 'node:fs'

import { openChrome, wait } from './lib/cdp.mjs'

const BASE = process.env.SHOT_BASE || 'http://localhost:38400'
const WIDTHS = (process.env.SHOT_WIDTHS || '1440').split(',').map(Number)
const PAGES = (process.env.SHOT_PAGES || '/').split(',')
const OUT = process.env.SHOT_OUT || 'shots/home'
const MAX = Number(process.env.SHOT_MAX || 40)
const SETTLE = Number(process.env.SHOT_SETTLE || 1500)
const PORT = Number(process.env.SHOT_PORT || 23010)
const REDUCED = process.env.SHOT_REDUCED === '1'
const INTRO = process.env.SHOT_INTRO === '1'
const INTRO_FRAMES = Number(process.env.SHOT_INTRO_FRAMES || 14)

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const chrome = await openChrome({ port: PORT, gpu: true })
  try {
    for (const width of WIDTHS) {
      const mobile = width < 700
      const height = mobile ? 844 : 900
      await chrome.viewport({ width, height, dpr: 1, mobile, reducedMotion: REDUCED })
      for (const page of PAGES) {
        const slug = page === '/' ? 'home' : page.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-')
        if (page === '/' && !INTRO) {
          await chrome.goto(BASE + '/docs', 500)
          await chrome.evaluate("sessionStorage.setItem('navreos:booted','1')")
        }
        await chrome.goto(BASE + page, 1200)
        const title = await chrome.evaluate('document.title')
        if (!/NAVREOS/i.test(title)) throw new Error(`wrong page: title "${title}" (another server on the port?)`)
        if (INTRO && page === '/') {
          for (let i = 0; i < INTRO_FRAMES; i += 1) {
            await chrome.screenshot(`${OUT}/intro-${width}-${String(i).padStart(2, '0')}.png`)
            await wait(1000)
          }
          continue
        }
        await wait(2500)
        const total = await chrome.evaluate('document.documentElement.scrollHeight')
        const overflow = await chrome.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        console.log(`${page} @${width}: "${title}" height ${total}, horizontal overflow ${overflow}px`)
        let index = 0
        const step = height - 80
        const scroller = await chrome.evaluate("document.getElementById('workspace') ? 'workspace' : ''")
        const totalScroll = scroller ? await chrome.evaluate("document.getElementById('workspace').scrollHeight") : total
        for (let y = 0; y < totalScroll && index < MAX; y += step, index += 1) {
          if (scroller) await chrome.evaluate(`document.getElementById('workspace').scrollTo({ top: ${y}, behavior: 'instant' })`)
          else await chrome.evaluate(`window.scrollTo({ top: ${y}, behavior: 'instant' })`)
          await wait(SETTLE)
          await chrome.screenshot(`${OUT}/${slug}-${width}-${String(index).padStart(2, '0')}.png`)
        }
      }
    }
    const errors = chrome.relevantErrors()
    if (errors.length) console.log('console errors:\n' + errors.join('\n'))
    else console.log('no console errors')
  } finally {
    await chrome.close()
  }
  return 0
}

process.exitCode = await main()

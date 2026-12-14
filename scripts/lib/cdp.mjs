// A minimal headless-Chrome session over the DevTools protocol (no Puppeteer, no dependency).
// Used by the screenshot and browser-flow scripts.
import { spawn } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

async function portAnswers(host, port) {
  try {
    const r = await fetch(`http://${host}:${port}/json/version`, { signal: AbortSignal.timeout(800) })
    return r.ok
  } catch {
    return false
  }
}

/**
 * Starts a private headless Chrome on `port` (its own throwaway profile) and attaches to its first page.
 * Refuses to start when something already answers on the port: a sibling session's Chrome would otherwise
 * be driven by this script.
 */
// CHROME_ARGS: extra Chrome flags separated by '|' (a flag may contain spaces, e.g. --host-resolver-rules=MAP host ip).
export async function openChrome({ port = 23010, gpu = true, angle = '', extraArgs = (process.env.CHROME_ARGS ?? '').split('|').map((s) => s.trim()).filter(Boolean) } = {}) {
  if ((await portAnswers('127.0.0.1', port)) || (await portAnswers('[::1]', port))) {
    throw new Error(`port ${port} already answers as a DevTools endpoint: another browser is using it, pick a different port`)
  }
  const profile = path.join(os.tmpdir(), `navreos-chrome-${port}`)
  const chrome = spawn(
    CHROME,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--window-size=1440,1000', ...(gpu ? ['--ignore-gpu-blocklist', ...(angle ? [`--use-angle=${angle}`] : [])] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), ...extraArgs, 'about:blank'],
    { stdio: 'ignore' },
  )
  let page = null
  for (let i = 0; i < 80 && !page; i += 1) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())
      page = list.find((t) => t.type === 'page') ?? null
    } catch {}
    if (!page) await wait(250)
  }
  if (!page) {
    chrome.kill()
    throw new Error(`Chrome did not expose a page target on port ${port} (set CHROME_PATH if Chrome lives elsewhere)`)
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let id = 0
  const pending = new Map()
  const errors = []
  const handlers = new Map()
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.method && handlers.has(msg.method)) for (const handler of handlers.get(msg.method)) handler(msg.params)
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) rej(new Error(msg.error.message))
      else res(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push((msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 1200))
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push(`[log] ${msg.params.entry.text.slice(0, 300)} ${msg.params.entry.url ?? ''}`)
    } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      errors.push(`[console:${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1600)}`)
    }
  }
  ws.onclose = () => {
    for (const { rej } of pending.values()) rej(new Error('the browser connection closed'))
    pending.clear()
  }
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id
      pending.set(i, { res, rej })
      ws.send(JSON.stringify({ id: i, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`)
    return r.result.value
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Log.enable')

  return {
    send,
    evaluate,
    errors,
    on(method, handler) {
      if (!handlers.has(method)) handlers.set(method, [])
      handlers.get(method).push(handler)
    },
    /** Errors worth reporting: favicon misses and aborted prefetches are noise. */
    relevantErrors: () => errors.filter((e) => !/favicon|ERR_BLOCKED_BY_CLIENT|net::ERR_ABORTED/.test(e)),
    async viewport({ width, height, dpr = 1, mobile = false, reducedMotion = false }) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile })
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile })
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] })
    },
    /** Navigates and waits for THAT navigation's load event, then `settle` more ms. */
    async goto(url, settle = 1500, timeout = 180_000) {
      let loaded = false
      const onLoad = () => {
        loaded = true
      }
      if (!handlers.has('Page.loadEventFired')) handlers.set('Page.loadEventFired', [])
      handlers.get('Page.loadEventFired').push(onLoad)
      try {
        const result = await send('Page.navigate', { url })
        if (result.errorText) throw new Error(`could not open ${url}: ${result.errorText}`)
        const end = Date.now() + timeout
        while (!loaded && result.loaderId) {
          if (Date.now() > end) throw new Error(`${url} did not finish loading in ${timeout / 1000}s`)
          await wait(150)
        }
      } finally {
        const list = handlers.get('Page.loadEventFired')
        list.splice(list.indexOf(onLoad), 1)
      }
      await wait(settle)
    },
    /** Polls a JS expression until it is truthy. Returns false on timeout. */
    async until(expression, timeout = 15_000) {
      const end = Date.now() + timeout
      while (Date.now() < end) {
        if (await evaluate(expression).catch(() => false)) return true
        await wait(200)
      }
      return false
    },
    /** Clicks the centre of the first element matching `selector` with a real mouse event. */
    async click(selector) {
      const rect = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
      if (!rect) throw new Error(`no element matches ${selector}`)
      await wait(120)
      const again = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: again.x, y: again.y })
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: again.x, y: again.y, button: 'left', clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: again.x, y: again.y, button: 'left', clickCount: 1 })
      await wait(200)
    },
    /** Types into a focused input the way a person would (one key event per character). */
    async type(selector, text) {
      await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select && el.select(); })()`)
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 })
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      for (const ch of text) await send('Input.insertText', { text: ch })
      await wait(150)
    },
    async key(k) {
      const code = { Tab: 9, Enter: 13, Escape: 27, Space: 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[k]
      const key = k === 'Space' ? ' ' : k
      const text = k === 'Enter' ? String.fromCharCode(13) : k === 'Space' ? ' ' : undefined
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: k, windowsVirtualKeyCode: code, ...(text ? { text } : {}) })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: k, windowsVirtualKeyCode: code })
      await wait(180)
    },
    async screenshot(file) {
      const shot = await send('Page.captureScreenshot', { format: 'png' })
      const { writeFileSync } = await import('node:fs')
      writeFileSync(file, Buffer.from(shot.data, 'base64'))
    },
    async close() {
      try {
        ws.close()
      } catch {}
      chrome.kill()
    },
  }
}

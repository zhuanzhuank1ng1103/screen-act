// screen-act visual fallback adapter.
// Reuses the vendored dsh-orb (MIT) Windows desktop backend/capture from the bundled vendor directory.
// The orb tool layer itself is NOT registered here; only backend primitives + observeDesktop are used.
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
// Vendored subset of dsh-orb-cordis v0.3.4 (MIT, Copyright (c) 2026 mini-yifan; see vendor/orb/LICENSE-dsh-orb).
// Keeping it inside this package removes the runtime dependency on another profile's dsh-orb install.
const DEFAULT_ORB_DIR = process.env.SCREEN_ACT_ORB_DIR || join(here, 'vendor', 'orb')

let cachedLib = null
async function loadOrb(orbDir) {
  if (cachedLib) return cachedLib
  const files = readdirSync(orbDir)
  // lasso-service.js is a different plugin entry; the backend chunk is lasso-<hash>.js.
  const candidates = files.filter((n) => /^lasso-.*\.js$/.test(n) && n !== 'lasso-service.js')
  const lasso = candidates.find((n) => /^lasso-[A-Za-z0-9_-]{8}\.js$/.test(n)) || candidates[0]
  if (!lasso) throw new Error('orb visual backend chunk not found in ' + orbDir)
  const m = await import(pathToFileURL(join(orbDir, lasso)).href)
  console.error('[screen-act-actions] orb lasso loaded from ' + join(orbDir, lasso) + ' exports=' + Object.keys(m).join(','))
  cachedLib = {
    createPlatformBackend: m.f,
    observeDesktop: m.s,
    compactForeground: m.i,
    requireScreen: m.c,
    requireNormalizedPosition: m.S,
    assertAllowedHotkey: m.y,
    delay: m.g,
  }
  return cachedLib
}

function publicScreen(s) {
  return { screenIndex: s.screenIndex, logicalWidth: s.logicalWidth, logicalHeight: s.logicalHeight, scale: s.scale, appName: s.appName, windowId: s.windowId }
}

export function createOrbVisualAdapter({ ctx, orbDir = DEFAULT_ORB_DIR, postActionWaitMs = 0, maxLongEdge = 1280 } = {}) {
  let backendPromise = null
  async function L() { return await loadOrb(orbDir) }
  async function backend() {
    if (!backendPromise) backendPromise = (async () => (await L()).createPlatformBackend('win32'))()
    return backendPromise
  }

  async function snapshot(signal, settleMs = 0) {
    const { observeDesktop } = await L()
    const b = await backend()
    const obs = await observeDesktop(ctx, b, signal, { settleMs, maxLongEdge, coordinateMode: 'millifraction' })
    return obs
  }

  function safeSignal(action) {
    const s = action && action.__signal
    return s && typeof s.throwIfAborted === 'function' ? s : new AbortController().signal
  }

  async function execute(action = {}) {
    const act = action?.act
    const signal = safeSignal(action)
    if (act === 'click' || act === 'type' || act === 'scroll') {
      if (!Array.isArray(action.position) || action.position.length !== 2) return { ok: false, act, error: 'position-required', detail: `${act} 需要 position:[x,y]（0–1000 比例坐标，基于最近一张附带截图）` }
      const posOk = action.position.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000)
      if (!posOk) return { ok: false, act, error: 'position-invalid', detail: 'position 必须是 [x,y]，两个 0–1000 的有限数字' }
    }
    if (act === 'scroll') {
      if (action.direction !== 'up' && action.direction !== 'down') return { ok: false, act, error: 'direction-invalid', detail: 'scroll 需要 direction:"up" 或 "down"' }
      const sl = Number(action.scrollLevel)
      if (!Number.isInteger(sl) || sl < 1 || sl > 10) return { ok: false, act, error: 'scrollLevel-invalid', detail: 'scrollLevel 必须是 1–10 的整数' }
    }
    if (act === 'wait') {
      const ms = Number(action.ms)
      if (!Number.isFinite(ms) || ms < 0 || ms > 60000) return { ok: false, act, error: 'ms-invalid', detail: 'wait 需要 ms：0–60000 的毫秒数' }
    }
    if (act === 'drag') {
      const valid = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000)
      if (!Array.isArray(action.startPosition) || action.startPosition.length !== 2 || !Array.isArray(action.endPosition) || action.endPosition.length !== 2) {
        return { ok: false, act, error: 'position-required', detail: 'drag 需要 startPosition:[x,y] 和 endPosition:[x,y]（0–1000 比例坐标，基于最近一张附带截图）' }
      }
      if (!valid(action.startPosition) || !valid(action.endPosition)) return { ok: false, act, error: 'position-invalid', detail: 'startPosition/endPosition 必须是 [x,y]，两个 0–1000 的有限数字' }
    }
    try {
      if (act === 'screenshot') {
        const obs = await snapshot(signal)
        if (obs.screens.length === 0) {
          return { ok: false, act, error: 'no-operable-window', detail: '没有可抓取的前台窗口（或抓取结果不可用）', observationMode: 'screenshot' }
        }
        return { ok: true, act: 'screenshot', blocks: obs.blocks, screens: obs.screens.map(publicScreen), observationMode: 'screenshot' }
      }
      if (act === 'wait') {
        const ms = Math.round(Number(action.ms))
        const { delay } = await L()
        await delay(ms, signal)
        const obs = await snapshot(signal)
        if (obs.screens.length === 0) {
          return { ok: true, act: 'wait', ms, blocks: [], foreground: obs.foreground, observationMode: 'screenshot', note: '等待结束，但没有可抓取的前台窗口' }
        }
        return { ok: true, act: 'wait', ms, blocks: obs.blocks, screens: obs.screens.map(publicScreen), foreground: obs.foreground, observationMode: 'attached' }
      }
      if (act === 'click' || act === 'type' || act === 'key' || act === 'scroll' || act === 'drag') {
        const { requireScreen, requireNormalizedPosition, assertAllowedHotkey } = await L()
        const b = await backend()
        const screens = await b.listScreens(signal)
        const screen = requireScreen(screens, Number.isFinite(Number(action.screenIndex)) ? Number(action.screenIndex) : (screens[0]?.index ?? 0))
        let meta = {}
        if (act === 'click') {
          const position = requireNormalizedPosition(action.position)
          await b.click({ screen, position, button: action.button === 'right' ? 'right' : 'left', count: action.count === 2 ? 2 : 1 }, signal)
          meta = { position }
        } else if (act === 'type') {
          const position = requireNormalizedPosition(action.position)
          const text = String(action.value ?? '')
          await b.typeText({ screen, position, text, replace: action.replace === true, submit: action.submit === true }, signal)
          meta = { position, text, replace: action.replace === true, submit: action.submit === true }
        } else if (act === 'scroll') {
          const position = requireNormalizedPosition(action.position)
          const scrollLevel = Number(action.scrollLevel)
          const direction = action.direction
          await b.scroll({ screen, position, direction, scrollLevel }, signal)
          meta = { position, direction, scrollLevel }
        } else if (act === 'drag') {
          const startPosition = requireNormalizedPosition(action.startPosition)
          const endPosition = requireNormalizedPosition(action.endPosition)
          await b.drag({ startScreen: screen, startPosition, endScreen: screen, endPosition }, signal)
          meta = { startPosition, endPosition }
        } else {
          const keys = Array.isArray(action.keys) ? action.keys.map(String) : (typeof action.key === 'string' && action.key.trim() ? action.key.split('+').map((k) => k.trim()).filter(Boolean) : [])
          if (!keys.length) return { ok: false, act, error: 'keys-required', detail: 'key act 需要 keys（如 ["ctrl","c"]）或 key（如 "ctrl+c"）' }
          assertAllowedHotkey(keys)
          await b.hotkey({ keys, ...(screen.windowId !== undefined ? { windowId: screen.windowId } : {}), ...(screen.transientWindowIds !== undefined ? { transientWindowIds: screen.transientWindowIds } : {}), ...(screen.appName !== undefined ? { appName: screen.appName } : {}) }, signal)
          meta = { keys }
        }
        if (postActionWaitMs > 0) await (await L()).delay(postActionWaitMs, signal)
        const { delay } = await L()
        let obs = await snapshot(signal)
        // S2 auto-settle: a click/key often starts a transition. Wait for the first stable frame
        // (same block signature twice) but never longer than ~700ms; the model rarely needs a wait turn now.
        if (obs.screens.length > 0) {
          const deadline = Date.now() + 700
          const sigOf = (o) => JSON.stringify(o.blocks || []).slice(0, 4000)
          let lastSig = sigOf(obs)
          while (Date.now() < deadline && !signal?.aborted) {
            await delay(120, signal)
            const nextObs = await snapshot(signal)
            if (nextObs.screens.length === 0) break
            obs = nextObs
            const nowSig = sigOf(nextObs)
            if (nowSig === lastSig) break
            lastSig = nowSig
          }
        }
        if (obs.screens.length === 0) {
          return { ok: true, act, ...meta, blocks: [], foreground: obs.foreground, observationMode: 'screenshot', note: '动作已执行，但动作后没有可抓取的前台窗口' }
        }
        return { ok: true, act, ...meta, blocks: obs.blocks, screens: obs.screens.map(publicScreen), foreground: obs.foreground, observationMode: 'attached' }
      }
      return { ok: false, act, error: 'visual-bad-action' }
    } catch (error) {
      const msg = error && error.message ? String(error.message) : String(error)
      console.error('[screen-act-actions] visual action failed: ' + (error?.stack ?? msg))
      return { ok: false, act, error: 'visual-action-failed', detail: msg.slice(0, 600) }
    }
  }

  return { name: 'visual', execute }
}

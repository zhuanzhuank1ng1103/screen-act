import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { apply } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const V1 = ['blob', 'star', 'cloud']
const MOODS = ['neutral', 'happy', 'thinking', 'surprised', 'grateful', 'sleepy', 'curious', 'shy', 'joyful']
const BLINKS = ['blink1', 'blink2', 'blink3', 'blinkhalf', 'blinkclosed']

test('V1 classic shapes: 50 frames each, no baked thinking bubble, seven dedicated symbols', () => {
  for (const shape of V1) {
    for (const mood of MOODS) {
      const svg = read(`lib/overlay/assets/companion-${shape}-${mood}.svg`)
      assert.ok(!svg.includes('data-part="overlay"'), `${shape} ${mood} must not bake an emotion symbol`)
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${mood}.png`, root)))
    }
    for (const blink of BLINKS) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${blink}.svg`, root)))
    for (const kind of ['idle', 'long']) {
      const count = kind === 'idle' ? 12 : 22
      for (let i = 1; i <= count; i++) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${kind}${i}.svg`, root)))
    }
    for (const d of ['dragL', 'dragR']) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${d}.svg`, root)))
    assert.equal(readdirSync(new URL('lib/overlay/assets/', root)).filter((n) => n.startsWith(`companion-${shape}-`) && n.endsWith('.png')).length, 50)
  }
  for (const mood of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious', 'shy']) {
    assert.ok(existsSync(new URL(`lib/overlay/assets/emotion-v1-${mood}.png`, root)))
  }
  assert.ok(read('index.js').includes("const MODERN_COMPANION_SHAPES = new Set(['blob', 'star', 'cloud', 'cat'"))
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('static bool IsClassicShapeKey'))
  assert.ok(cs.includes('static readonly int[] CLASSIC_IDLE_MS'))
  assert.ok(cs.includes('emotionSymbolsV1'))
})

test('V1 classic shapes: automatic thinking / curious 2s / happy / grateful / surprised wiring', async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms))
  for (const shape of V1) {
    const sent = []
    const handlers = new Map(), cleanups = [], tools = new Map()
    const services = { sessionController: { state: async () => ({ running: false, queue: [] }), events: async () => ({ records: [] }), cancel: async () => true, list: async () => ({ items: [] }) } }
    const ctx = {
      on(name, fn) { const arr = handlers.get(name) || []; arr.push(fn); handlers.set(name, arr); return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) } },
      effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
      tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
      get(name) { return services[name] },
    }
    __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: (line) => { sent.push(line); return true }, stop: async () => true })
    apply(ctx, { ownerSessionId: `s-v1-${shape}`, autoStart: false, voiceEnabled: false, takeoverGuard: true, companionShape: shape })
    try {
      const se = handlers.get('session/event')[0]
      const event = (type, data) => se({ id: `s-v1-${shape}` }, { type, data, time: Date.now() })
      const moods = () => sent.filter((x) => x.startsWith('MOOD '))
      sent.length = 0
      event('turn/start', { turn: 1 })
      event('user/message', { content: [{ type: 'text', text: '帮我看看这个' }] })
      assert.deepEqual(moods(), ['MOOD thinking', 'MOOD curious'], `${shape}: curious follows the first message`)
      await tick(2080)
      assert.deepEqual(moods(), ['MOOD thinking', 'MOOD curious', 'MOOD thinking'], `${shape}: thinking resumes after two seconds`)
      event('turn/end', { reason: { kind: 'completed' } })
      assert.equal(moods().at(-1), 'MOOD happy', `${shape}: completed shows happy`)
      event('turn/start', { turn: 2 })
      event('user/message', { content: [{ type: 'text', text: '谢谢你' }] })
      event('turn/end', { reason: { kind: 'completed' } })
      assert.ok(moods().includes('MOOD grateful'), `${shape}: thanks ends grateful`)
      event('turn/start', { turn: 3 })
      event('turn/end', { reason: { kind: 'error' } })
      assert.equal(moods().at(-1), 'MOOD surprised', `${shape}: error shows surprised`)
    } finally {
      for (const c of cleanups) { try { c() } catch { } }
      __setOverlaySessionForTest(null)
    }
  }
})

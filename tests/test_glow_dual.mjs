import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'

function makeCtx() {
  const handlers = new Map()
  const cleanups = []
  const tools = new Map()
  const services = { sessionController: { state: async () => ({ running: false, queue: [] }), events: async () => ({ records: [] }), cancel: async () => true, list: async () => ({ items: [] }) } }
  const ctx = {
    on(name, fn) { const arr = handlers.get(name) || []; arr.push(fn); handlers.set(name, arr); return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) } },
    effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(name) { return services[name] },
  }
  return { ctx, handlers, cleanups, services, tools }
}

test('P5 host: status glow carries DUAL only while native CUA glow is active', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: (line) => { sent.push(line); return true }, stop: async () => true })
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  try {
    const hud = h.tools.get('screen_hud')
    assert.ok(hud, 'screen_hud registered')
    const glow = async () => {
      const r = await hud.execute({ action: 'glow', ms: 1000 }, { agent: { id: 's-test' } })
      assert.equal(r.ok, true, 'glow action should be sent')
      return sent.slice().reverse().find((x) => x.startsWith('LOOK '))
    }
    sent.length = 0
    assert.equal(await glow(), 'LOOK OCR 1000', 'without cua: no DUAL')

    sent.length = 0
    const te = h.handlers.get('tools/execute')[0]
    assert.ok(te, 'tools/execute handler registered')
    await te({ name: 'cua_run_code', agent: { id: 's-test' } }, async () => { assert.equal(await glow(), 'LOOK OCR 1000 DUAL', 'inside cua_run_code: inner ring DUAL'); return 'ok' })
    assert.ok(sent.includes('LOOKDUAL 0'), 'after cua exec completes without submit: leave DUAL')

    sent.length = 0
    const submit = h.handlers.get('cua/operation-submit')[0]
    assert.ok(submit, 'cua/operation-submit listener registered')
    submit({ sessionId: 's-test' })
    assert.ok(sent.includes('LOOKDUAL 1'), 'submit marks native CUA glow active')
    await glow()
    assert.equal(sent.slice().reverse().find((x) => x.startsWith('LOOK ')), 'LOOK OCR 1000 DUAL', 'within 60s window: DUAL')

    sent.length = 0
    const se = h.handlers.get('session/event')[0]
    se({ id: 's-test' }, { type: 'turn/end', data: { reason: { kind: 'completed' } }, time: Date.now() })
    assert.ok(sent.includes('LOOKDUAL 0'), 'turn/end clears coexist flag')
    await glow()
    assert.equal(sent.slice().reverse().find((x) => x.startsWith('LOOK ')), 'LOOK OCR 1000', 'after turn/end: outer ring again (no DUAL)')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('P5 host: lookGlow=false blocks both automatic and manual glow commands', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: (line) => { sent.push(line); return true }, stop: async () => true })
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: false })
  try {
    const r = await h.tools.get('screen_hud').execute({ action: 'glow', ms: 1000 }, { agent: { id: 's-test' } })
    assert.equal(r.ok, false)
    assert.equal(sent.some((x) => x.startsWith('LOOK ')), false, 'lookGlow=false must not emit LOOK')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('P11 static: 官方版 RenderGlowOfficial 仍保留 coexistNative 的内圈 inset', () => {
  const src = readFileSync(new URL('../lib/overlay/LookGlowForm.cs', import.meta.url), 'utf8')
  assert.equal(src.includes('public void SetCuaCoexistence(bool on)'), true)
  assert.equal(src.includes('double inset = coexistNative ? Math.Max(14.0, Math.Min(28.0, glowDepth * 0.28)) : 0.0;'), true)
  assert.equal(src.includes('(coexistNative ? 1 : 0)'), true, 'cache key must include DUAL state')
  assert.equal(src.includes('void RenderGlowLegacy(DateTime now, double vis)'), true, 'legacy kept but not called from TickGlow')
})

test('P13 static: 光效首亮前延迟预热官方定格帧缓存', () => {
  const src = readFileSync(new URL('../lib/overlay/LookGlowForm.cs', import.meta.url), 'utf8')
  const overlay = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.equal(src.includes('public void PrewarmIfIdle()'), true)
  assert.equal(src.includes('prewarmTimer = new System.Windows.Forms.Timer { Interval = 500 };'), true)
  assert.equal(src.includes('void DoPrewarm()'), true)
  assert.equal(src.includes('if (Visible || IsDisposed || Disposing) return;'), true)
  assert.equal(overlay.includes('if (cfgLookGlow && lookGlow != null) lookGlow.PrewarmIfIdle();'), true)
})

test('P14 static: v1 拖动恢复，OnOverlayMouseMove 不再用 IsV2Companion 拦截', () => {
  const src = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  const a = src.indexOf('void OnOverlayMouseMove')
  const b = src.indexOf('void OnOverlayMouseUp', a)
  assert.ok(a > 0 && b > a, 'mouse move/up handlers found')
  const seg = src.slice(a, b)
  assert.equal(seg.includes('if (!IsV2Companion())'), false, 'v1 drag would be gated off again')
  assert.equal(seg.includes('if (dx * dx + dy * dy >= 25) dragging = true;'), true)
})

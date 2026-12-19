import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply, __overlayTest } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'

function makeCtx() {
  const handlers = new Map()
  const cleanups = []
  const tools = new Map()
  const cancelCalls = []
  const services = {
    sessionController: {
      cancel: async ({ sessionId }) => { cancelCalls.push(sessionId); return true },
      list: async () => ({ items: [] }),
    },
  }
  const ctx = {
    on(name, fn) {
      const arr = handlers.get(name) || []
      arr.push(fn)
      handlers.set(name, arr)
      return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) }
    },
    effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(name) { return services[name] },
  }
  return { ctx, handlers, cleanups, tools, cancelCalls, services }
}

test('P15 hint label: 长文本取第一句/分句并带省略号，短句不变', () => {
  const f = __overlayTest.shortHintLabel
  assert.equal(f('点：保存'), '点：保存')
  assert.equal(f('  点： 保存  '), '点： 保存')
  assert.equal(f('点这里，然后等它打开。'), '点这里，然后等它打开。')
  const long = '我会帮你把这里的保存按钮点一下，这样就可以保存当前文件。'
  assert.equal(f(long), '我会帮你把这里的保存按钮点一下…')
  const noPunct = '把鼠标移到左上角的返回箭头那里然后慢慢地点一下它'
  const out = f(noPunct)
  assert.equal(Array.from(out).length, 20)
  assert.equal(out.endsWith('…'), true)
  assert.equal(f(''), '')
})

test('P15 static: 抽屉尺寸按 DPI 的 CSS 逻辑尺寸换算（280 CSS 宽）', () => {
  const src = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.equal(src.includes('float W = 280f * uiScale, PAD = 16f * uiScale'), true)
  assert.equal(src.includes('Math.Max(213f, wa.Height / uiScale * 0.62f)'), true)
  assert.equal(src.includes('using (var gr = Graphics.FromHwnd(Handle)) overlayUiScale = Math.Max(0.75f, gr.DpiX / 96f);'), true)
  assert.equal(src.includes('const float W = 420f'), false, '旧的固定 420 物理宽应已删')
})

test('P15 static: system 主题被解析成真实 dark/light（不再把 system 当 light）', () => {
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.equal(src.includes('function readWindowsAppsDark()'), true)
  assert.equal(src.includes("if (pref === 'light' || pref === 'dark') return pref"), true)
  assert.equal(src.includes("return readWindowsAppsDark() ? 'dark' : 'light'"), true)
})

test('P15 T03: 等审批时 INPUT_IDLE 不 latch/cancel；刚答完 1.5s 内也不 latch', async () => {
  const h = makeCtx()
  __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: () => true, stop: async () => true })
  apply(h.ctx, { ownerSessionId: 's-t1', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const emit = (sid, event) => h.handlers.get('session/event')[0]({ id: sid }, event)
    emit('s-t1', { type: 'turn/start', data: { turn: 1 }, time: 1000 })

    let releaseExec = null
    const held = new Promise((r) => { releaseExec = r })
    const execP = h.handlers.get('tools/execute')[0]({ name: 'cua_run_code', agent: { id: 's-t1' } }, async () => { await held; return 'ok' })

    // 审批请求挂起（悬浮窗与 DSH 原生同时等用户点允许）
    let resolveNative = null
    const nativeP = new Promise((r) => { resolveNative = r })
    const approvalP = h.handlers.get('approval/request')[0]({
      agent: { id: 's-t1' }, toolName: 'cua_run_code', displayReason: 'open browser',
      signal: new AbortController().signal,
    }, () => nativeP)
    await new Promise((r) => setTimeout(r, 10))

    // 用户移动鼠标去点“允许”
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 20))
    assert.deepEqual(h.cancelCalls, [], '等审批时的鼠标输入不应 cancel 本轮')
    assert.equal(__overlayTest.interruptGate.isLatched('s-t1'), false, '等审批时不应 latch')

    // 用户在悬浮窗/原生卡点了允许
    resolveNative('allowed-once')
    await approvalP
    await new Promise((r) => setTimeout(r, 10))

    // 刚点完审批，鼠标还有余动 + INPUT_IDLE 仍报刚有输入
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 20))
    assert.deepEqual(h.cancelCalls, [], '刚点完审批的输入不应立刻被当成接管')
    assert.equal(__overlayTest.interruptGate.isLatched('s-t1'), false)

    releaseExec()
    await execP
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

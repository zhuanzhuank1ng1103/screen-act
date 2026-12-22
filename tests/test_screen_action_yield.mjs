// own-loop yield: screen_action (not the legacy cua_run_code path) must yield when the user is using mouse/keyboard.
import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, __overlayTest } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'
import { renderScreenBlocks } from '../unified/index.js'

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

test('screen_action yield: user still moving mouse -> pre-execute waits then denies with gentle bubble', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424243, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-yield-pre', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  const keepMoving = setInterval(() => { try { __overlayTest.handleOverlayEvent('INPUT_IDLE 40') } catch { } }, 80)
  try {
    try { __overlayTest.handleOverlayEvent('INPUT_IDLE 40') } catch { }
    const pre = h.handlers.get('tools/pre-execute')[0]
    let nextCalled = false
    const r = await pre({ name: 'screen_action', agent: { id: 's-yield-pre' }, arguments: { act: 'observe', window: 'X' } }, async () => { nextCalled = true; return 'next' })
    assert.equal(nextCalled, false, 'denied call must not reach the action')
    assert.equal(r && r.kind, 'deny')
    assert.match(String(r.reason), /让路/)
    assert.ok(sent.some((x) => x.startsWith('SAY ') && x.includes('我先停这一步')), 'gentle bubble prompt sent')
    assert.ok(__overlayTest.interruptGate.isLatched('s-yield-pre'), 'user-input latch set')
    // latch: subsequent screen_action is denied immediately until a new user message arrives
    const r2 = await pre({ name: 'screen_action', agent: { id: 's-yield-pre' }, arguments: { act: 'observe' } }, async () => 'next2')
    assert.equal(r2.kind, 'deny')
    assert.match(String(r2.reason), /新消息/)
    // a new user message clears the latch
    const se = h.handlers.get('session/event')[0]
    se({ id: 's-yield-pre' }, { type: 'user/message', data: { source: { kind: 'user' } }, time: Date.now() })
    assert.equal(__overlayTest.interruptGate.isLatched('s-yield-pre'), false)
  } finally {
    clearInterval(keepMoving)
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('screen_action yield: in-flight action is aborted mid-call when INPUT_IDLE shows user input', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424244, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-yield-flight', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  try {
    const te = h.handlers.get('tools/execute')[0]
    const execObj = { name: 'screen_action', agent: { id: 's-yield-flight' }, signal: new AbortController().signal }
    let abortSeen = false
    const p = te(execObj, async () => await new Promise((resolve) => {
      assert.ok(execObj.signal && typeof execObj.signal.aborted === 'boolean', 'exec.signal replaced with our AbortSignal')
      execObj.signal.addEventListener('abort', () => { abortSeen = true; resolve('aborted') }, { once: true })
      setTimeout(() => resolve('timeout'), 2000)
    }))
    await new Promise((r) => setTimeout(r, 50))
    __overlayTest.handleOverlayEvent('INPUT_IDLE 50')
    const out = await p
    assert.equal(abortSeen, true, 'replaced signal was aborted by INPUT_IDLE')
    assert.equal(out, 'aborted')
    assert.ok(sent.some((x) => x.startsWith('SAY ') && x.includes('我先停这一步')), 'bubble prompt on in-flight yield')
    assert.ok(sent.some((x) => x === 'STATUS hand|你动鼠标啦，我先停这一步～'), 'status bubble says the gentle sentence')
    assert.ok(__overlayTest.interruptGate.isLatched('s-yield-flight'))
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('screen_action yield: when user is idle long enough the action proceeds normally', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424245, send: (line) => { sent.push(line); return true }, stop: async () => true })
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-yield-ok', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  try {
    __overlayTest.handleOverlayEvent('INPUT_IDLE 5000')
    const pre = h.handlers.get('tools/pre-execute')[0]
    let ok = false
    const r = await pre({ name: 'screen_action', agent: { id: 's-yield-ok' }, arguments: { act: 'observe', window: 'X' } }, async () => { ok = true; return 'go' })
    assert.equal(ok, true)
    assert.equal(r, 'go')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('new user instruction aborts an in-flight screen_action without latching it', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424246, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-steer', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  try {
    const te = h.handlers.get('tools/execute')[0]
    const se = h.handlers.get('session/event')[0]
    const execObj = { name: 'screen_action', agent: { id: 's-steer' }, signal: new AbortController().signal }
    let abortSeen = false
    const p = te(execObj, async () => await new Promise((resolve) => {
      execObj.signal.addEventListener('abort', () => { abortSeen = true; resolve('aborted') }, { once: true })
      setTimeout(() => resolve('timeout'), 2000)
    }))
    await new Promise((r) => setTimeout(r, 40))
    se({ id: 's-steer' }, { type: 'user/message', data: { source: { kind: 'user' } }, time: Date.now() })
    const out = await p
    assert.equal(abortSeen, true, 'in-flight screen_action aborted by new user instruction')
    assert.equal(out, 'aborted')
    assert.ok(sent.some((x) => x.startsWith('STATUS ') && x.includes('收到新指示')), 'bubble acknowledges the new instruction')
    assert.equal(__overlayTest.interruptGate.isLatched('s-steer'), false, 'new instruction must not be blocked by a latch')
    // the new instruction can call screen_action right away (user input idle telemetry is quiet)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 5000')
    const pre = h.handlers.get('tools/pre-execute')[0]
    const r = await pre({ name: 'screen_action', agent: { id: 's-steer' }, arguments: { act: 'observe', window: 'X' } }, async () => 'go')
    assert.equal(r, 'go', 'screen_action works after the interrupting instruction')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('new user instruction during the pre-action wait cancels it without latching', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424247, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-steer-wait', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  const keepMoving = setInterval(() => { try { __overlayTest.handleOverlayEvent('INPUT_IDLE 40') } catch { } }, 80)
  try {
    __overlayTest.handleOverlayEvent('INPUT_IDLE 40')
    const pre = h.handlers.get('tools/pre-execute')[0]
    const se = h.handlers.get('session/event')[0]
    let nextCalled = false
    const p = pre({ name: 'screen_action', agent: { id: 's-steer-wait' }, arguments: { act: 'observe' } }, async () => { nextCalled = true; return 'next' })
    await new Promise((r) => setTimeout(r, 150))
    se({ id: 's-steer-wait' }, { type: 'user/message', data: { source: { kind: 'user' } }, time: Date.now() })
    const r = await p
    assert.equal(nextCalled, false, 'old instruction action must not proceed')
    assert.equal(r.kind, 'deny')
    assert.match(String(r.reason), /新指示/)
    assert.equal(__overlayTest.interruptGate.isLatched('s-steer-wait'), false, 'waiting action canceled by new instruction does not latch')
  } finally {
    clearInterval(keepMoving)
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('aborted screen_action tells the model to follow the newest user instruction instead of retrying', () => {
  const text = renderScreenBlocks({ ok: false, act: 'click', error: 'aborted', engine: 'uia' })[0].text
  assert.match(text, /用户动了键鼠，或者发来了新的指示/)
  assert.match(text, /按用户最新的指示来/)
  assert.match(text, /不要重复刚才的动作/)
})

test('aborted outcome keeps a gentle waiting bubble instead of an error bubble', async () => {
  const { screenActionOutcome, phaseBubbleText } = await import('../lib/task-phase.mjs')
  const o = screenActionOutcome({ kind: 'accept', content: [{ type: 'text', text: 'screen_action 失败 · act=invoke · error=aborted' }] }, {})
  assert.equal(o.ok, false)
  assert.equal(o.error, 'aborted')
  assert.equal(o.aborted, true)
  assert.match(phaseBubbleText('waiting', {}, o), /先听你的/)
})

test('screen_action yield protects every session even when caller is not ownerSession', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424248, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-owner-only', autoStart: false, voiceEnabled: false, takeoverGuard: true, lookGlow: true })
  const keepMoving = setInterval(() => { try { __overlayTest.handleOverlayEvent('INPUT_IDLE 40') } catch { } }, 80)
  try {
    __overlayTest.handleOverlayEvent('INPUT_IDLE 40')
    const pre = h.handlers.get('tools/pre-execute')[0]
    let nextCalled = false
    const r = await pre({ name: 'screen_action', agent: { id: 'some-other-session' }, arguments: { act: 'observe' } }, async () => { nextCalled = true; return 'next' })
    assert.equal(nextCalled, false)
    assert.equal(r.kind, 'deny')
    assert.match(String(r.reason), /让路/)
  } finally {
    clearInterval(keepMoving)
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('让路等待 setting controls how long the pre-action wait may take', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424249, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-yield-fast', autoStart: false, voiceEnabled: false, takeoverGuard: true, yieldWaitMs: 1000, lookGlow: true })
  const keepMoving = setInterval(() => { try { __overlayTest.handleOverlayEvent('INPUT_IDLE 40') } catch { } }, 80)
  try {
    __overlayTest.handleOverlayEvent('INPUT_IDLE 40')
    const pre = h.handlers.get('tools/pre-execute')[0]
    const t0 = Date.now()
    const r = await pre({ name: 'screen_action', agent: { id: 's-yield-fast' }, arguments: { act: 'observe' } }, async () => 'next')
    const elapsed = Date.now() - t0
    assert.equal(r.kind, 'deny')
    assert.ok(elapsed >= 800 && elapsed < 2000, 'with yieldWaitMs=1000 the wait should end near 1s, got ' + elapsed + 'ms')
  } finally {
    clearInterval(keepMoving)
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

test('DSH-level "Error: tool call aborted" is classified as our aborted/yield outcome', async () => {
  const { screenActionOutcome } = await import('../lib/task-phase.mjs')
  const o = screenActionOutcome({ kind: 'accept', isError: true, content: [{ type: 'text', text: 'Error: tool call aborted' }] }, { isError: true, content: [{ type: 'text', text: 'Error: tool call aborted' }] })
  assert.equal(o.ok, false)
  assert.equal(o.error, 'aborted')
  assert.equal(o.aborted, true)
})

test('manual 交给我 works even when 抢输入保护 is off: cancels turn, latches, shows a bubble', async () => {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424250, send: (line) => { sent.push(line); return true }, stop: async () => true })
  __overlayTest.resetUserTakeoverNotice()
  const h = makeCtx()
  const cancelled = []
  h.services.sessionController.cancel = async (arg) => { cancelled.push(arg); return true }
  apply(h.ctx, { ownerSessionId: 's-manual', autoStart: false, voiceEnabled: false, takeoverGuard: false, lookGlow: true })
  try {
    await __overlayTest.handleChatAction({ type: 'trace-handover' })
    assert.ok(cancelled.some((a) => a && a.sessionId === 's-manual'), 'session cancel was called')
    const latches = __overlayTest.interruptGate.snapshot().latches || []
    const hit = latches.find((l) => l.sessionId === 's-manual')
    assert.ok(hit && hit.reason === 'handover', 'handover latch recorded')
    assert.ok(sent.some((x) => x.startsWith('SAY ') && x.includes('交给你啦')), 'handover bubble shown')
    // auto yield is off, but manual handover latch must still stop screen_action
    const pre = h.handlers.get('tools/pre-execute')[0]
    let nextCalled = false
    const r = await pre({ name: 'screen_action', agent: { id: 's-manual' }, arguments: { act: 'observe', window: 'X' } }, async () => { nextCalled = true; return 'next' })
    assert.equal(nextCalled, false)
    assert.equal(r.kind, 'deny')
    assert.match(String(r.reason), /已经接手/)
    // new user message clears the latch and allows screen_action again
    h.handlers.get('session/event')[0]({ id: 's-manual' }, { type: 'user/message', data: { source: { kind: 'user' } }, time: Date.now() })
    const r2 = await pre({ name: 'screen_action', agent: { id: 's-manual' }, arguments: { act: 'observe', window: 'X' } }, async () => 'go')
    assert.equal(r2, 'go')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

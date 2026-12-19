import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, __overlayTest } from '../index.js'

/**
 * 不启动真实 overlay / 不导入 DSH host：用假的 ctx 调 apply()，驱动真实注册的回调。
 * T03 v3 的接线：
 *   turn/start → cua_run_code 进行中（tools/execute 包住，exec.signal 被换成我们的 AbortController）
 *   → 只有 cua/operation-submit 的 useSystemInput + cua/operation-prepare 的 input 武装之后，
 *     INPUT_IDLE 0 才 abort 当次 signal（AbortError）；不 cancel 整轮、不置整轮闩锁。
 *   只读 screenshot / 后台窗口 click（useSystemInput:false）不算“用鼠标”，用户动鼠标不中止。
 *   全停（stopFromOverlay）仍然 cancel + stop 闩锁到新用户消息。
 */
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

test('T03 v3 wiring: 只读/后台 cua 用户动鼠标不中止；系统输入 armed 后输入才 abort 当次；全停仍整轮锁', async () => {
  __overlayTest.takeoverTrace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  let releaseExec = null
  let execPromise = null
  let finishSys = null
  try {
    const emit = (sessionId, event) => h.handlers.get('session/event')[0]({ id: sessionId }, event)
    const submit = (payload) => h.handlers.get('cua/operation-submit')[0](payload)
    const prepare = (payload) => h.handlers.get('cua/operation-prepare')[0](payload)
    emit('s-test', { type: 'turn/start', data: { turn: 1 }, time: 1000 })

    // 模型思考、没有 cua_run_code 在执行时，用户打字/鼠标输入不中止、不 cancel、不闩锁。
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(h.cancelCalls, [], '没有 cua 在执行时不应 cancel turn')
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), false, 'thinking/无动作时不应闩锁')

    let release = null
    const held = new Promise((r) => { release = r })
    releaseExec = release
    const execObj = { name: 'cua_run_code', agent: { id: 's-test' } }
    execPromise = h.handlers.get('tools/execute')[0](execObj, async () => { await held; return 'cua-done' })
    assert.ok(execObj.signal && typeof execObj.signal.aborted === 'boolean', 'tools/execute 应把 exec.signal 换成我们的 signal')
    assert.equal(execObj.signal.aborted, false)

    // 1) 只读 screenshot（无 input）：用户动鼠标不算接管，不中止。
    submit({ sessionId: 's-test', method: 'screenshot', finished: new Promise(() => { }) })
    prepare({ sessionId: 's-test', method: 'screenshot' })
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, false, '只读 cua 不应因用户动鼠标被中止')

    // 2) 后台窗口 click（useSystemInput:false，带 pointer input）：不算用真鼠标，不中止。
    submit({ sessionId: 's-test', method: 'click', useSystemInput: false, finished: new Promise(() => { }) })
    prepare({ sessionId: 's-test', method: 'click', input: { type: 'pointer' } })
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, false, '后台窗口点击 (useSystemInput:false) 不算抢真鼠标')

    // 3) 系统 click（useSystemInput:true）经 submit → prepare 武装：之后用户输入才 abort 当次 signal。
    const finSys = new Promise((r) => { finishSys = r })
    submit({ sessionId: 's-test', method: 'click', useSystemInput: true, finished: finSys })
    await new Promise((r) => setTimeout(r, 5))
    prepare({ sessionId: 's-test', method: 'click', input: { type: 'pointer' } })
    await new Promise((r) => setTimeout(r, 5))
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, true, '系统输入 armed 后用户输入应只中止这一次 cua_run_code 的 signal')
    assert.equal(execObj.signal.reason?.name, 'AbortError')
    assert.deepEqual(h.cancelCalls, [], '不应 cancel 整轮')
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), false, '不应置整轮闩锁')

    const recs = __overlayTest.takeoverTrace.snapshot()
    assert.ok(recs.some((r) => r.path === 'overlay-input-abortcall' && r.abortKind === 'cua-abort' && r.tCancelNs === null), '应记 per-call abort trace，且没有 cancel')

    const pre = h.handlers.get('tools/pre-execute')[0]
    const nextCua = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(nextCua, 'NEXT', 'T03 v3 不会因为用户接管而永久拒绝本轮后续 cua_run_code（也不再有 600ms 静默门）')

    // 其他工具不受影响（守卫只碰 cua_run_code）
    const otherTool = await pre({ name: 'screen_look', agent: { id: 's-test' } }, async () => 'NEXT')
    assert.equal(otherTool, 'NEXT')

    // 全停：stopFromOverlay 先置 stop 闩锁再 cancel；这是唯一会整轮锁的路径（到新用户消息）。
    await __overlayTest.stopFromOverlay(null)
    assert.ok(h.cancelCalls.includes('s-test'), 'stopFromOverlay 应调用 cancel')
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), true, '全停后应有 stop 闩锁')
    const denied2 = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(denied2?.kind, 'deny', '全停后 cua_run_code 应被拒')
    assert.match(String(denied2.reason), /全停/)

    emit('s-test', { type: 'user/message', data: { source: { kind: 'user' } }, time: 2000 })
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), false, '新的用户消息应清 stop 锁')
    const allowed = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(allowed, 'NEXT', '用户新消息后 cua_run_code 应可再调')
  } finally {
    try { finishSys?.() } catch { }
    try { releaseExec?.() } catch { }
    if (execPromise) { try { await execPromise } catch { } }
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

test('T03 v3 边界: operation finished 后解除武装；typeText 也按系统输入武装', async () => {
  __overlayTest.takeoverTrace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-2', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  let releaseExec = null
  let execPromise = null
  let resolveTypeFin = null
  try {
    const submit = (payload) => h.handlers.get('cua/operation-submit')[0](payload)
    const prepare = (payload) => h.handlers.get('cua/operation-prepare')[0](payload)
    let release = null
    const held = new Promise((r) => { release = r })
    releaseExec = release
    const execObj = { name: 'cua_run_code', agent: { id: 's-2' } }
    execPromise = h.handlers.get('tools/execute')[0](execObj, async () => { await held; return 'cua-done' })

    // 系统 click：武装 → finished 兑现 → 解除武装；之后用户输入不应再中止。
    let resolveFin = null
    submit({ sessionId: 's-2', method: 'click', useSystemInput: true, finished: new Promise((r) => { resolveFin = r }) })
    await new Promise((r) => setTimeout(r, 3))
    prepare({ sessionId: 's-2', method: 'click', input: { type: 'pointer' } })
    await new Promise((r) => setTimeout(r, 3))
    resolveFin()
    await new Promise((r) => setTimeout(r, 10))
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, false, 'finished 后应解除武装，不再中止')

    // typeText（useSystemInput 字段不在 submit 上；Windows 上它始终是系统输入）→ prepare 武装 → abort。
    submit({ sessionId: 's-2', method: 'typeText', finished: new Promise((r) => { resolveTypeFin = r }) })
    await new Promise((r) => setTimeout(r, 3))
    prepare({ sessionId: 's-2', method: 'typeText', input: { type: 'text', text: 'x' } })
    await new Promise((r) => setTimeout(r, 3))
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, true, 'typeText 也应按系统输入武装，用户输入时 abort')
  } finally {
    try { resolveTypeFin?.() } catch { }
    await new Promise((r) => setTimeout(r, 5))
    try { releaseExec?.() } catch { }
    if (execPromise) { try { await execPromise } catch { } }
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

test('T03 v3 边界: finished 拒绝也解除武装（cuaSystemInputActive 不泄漏）', async () => {
  __overlayTest.takeoverTrace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-3', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  let releaseExec = null
  let execPromise = null
  try {
    const submit = (payload) => h.handlers.get('cua/operation-submit')[0](payload)
    const prepare = (payload) => h.handlers.get('cua/operation-prepare')[0](payload)
    const held = new Promise((r) => { releaseExec = r })
    const execObj = { name: 'cua_run_code', agent: { id: 's-3' } }
    execPromise = h.handlers.get('tools/execute')[0](execObj, async () => { await held; return 'ok' })
    const before = __overlayTest.getCuaSystemInputActive()
    let rejectFin = null
    submit({ sessionId: 's-3', method: 'click', useSystemInput: true, finished: new Promise((_, rej) => { rejectFin = rej }) })
    await new Promise((r) => setTimeout(r, 3))
    prepare({ sessionId: 's-3', method: 'click', input: { type: 'pointer' } })
    await new Promise((r) => setTimeout(r, 3))
    assert.equal(__overlayTest.getCuaSystemInputActive(), before + 1, 'prepare 后武装 +1')
    rejectFin(new Error('native finished rejected'))
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(__overlayTest.getCuaSystemInputActive(), before, 'finished 拒绝后应解除武装（不泄漏）')
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, false, '解除武装后用户输入不应再中止 cua_run_code')
  } finally {
    try { releaseExec?.() } catch { }
    if (execPromise) { try { await execPromise } catch { } }
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

test('T03 v3 边界: 后台 click 的 prepare 不会误配到 pending 的系统 click（按 windowId 配对）', async () => {
  __overlayTest.takeoverTrace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-4', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  let releaseExec = null
  let execPromise = null
  try {
    const submit = (payload) => h.handlers.get('cua/operation-submit')[0](payload)
    const prepare = (payload) => h.handlers.get('cua/operation-prepare')[0](payload)
    const held = new Promise((r) => { releaseExec = r })
    const execObj = { name: 'cua_run_code', agent: { id: 's-4' } }
    execPromise = h.handlers.get('tools/execute')[0](execObj, async () => { await held; return 'ok' })
    let finA = null, finB = null
    // A: 系统 click (pending)；B: 后台窗口 click (useSystemInput:false)，同 method。
    submit({ sessionId: 's-4', method: 'click', useSystemInput: true, target: { windowId: 'wA' }, finished: new Promise((r) => { finA = r }) })
    submit({ sessionId: 's-4', method: 'click', useSystemInput: false, target: { windowId: 'wB' }, finished: new Promise((r) => { finB = r }) })
    await new Promise((r) => setTimeout(r, 3))
    // B 的 prepare 先到 → 应按 windowId 配到 B（不武装）
    prepare({ sessionId: 's-4', method: 'click', windowId: 'wB', input: { type: 'pointer' } })
    await new Promise((r) => setTimeout(r, 3))
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, false, '后台 click 的 prepare 不该武装系统点击')
    // A 的 prepare 到 → 武装 → 用户输入 → abort 当次
    prepare({ sessionId: 's-4', method: 'click', windowId: 'wA', input: { type: 'pointer' } })
    await new Promise((r) => setTimeout(r, 3))
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(execObj.signal.aborted, true, '系统 click 的 prepare 后用户输入应 abort')
    finA?.(); finB?.()
  } finally {
    try { releaseExec?.() } catch { }
    if (execPromise) { try { await execPromise } catch { } }
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

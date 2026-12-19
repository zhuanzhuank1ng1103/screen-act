import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, __overlayTest } from '../index.js'

/**
 * 不启动真实 overlay / 不导入 DSH host：用假的 ctx 调 apply()，驱动真实注册的回调，
 * 验证 T03 的接线：
 *   turn/start → cua_run_code 进行中（tools/execute 包住）→ INPUT_IDLE 0 → 闩锁 + cancel。
 *   随后的 cua_run_code 在 tools/pre-execute 直接被拒；用户新消息清锁；stopFromOverlay 也置锁。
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

test('T03 wiring: cua 进行中输入 → 闩锁 + cancel；pre-execute 拒绝；新用户消息清锁；全停也置锁', async () => {
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    assert.equal(h.tools.has('screen_look'), true, 'apply 后应注册了工具')
    const emit = (sessionId, event) => h.handlers.get('session/event')[0]({ id: sessionId }, event)

    emit('s-test', { type: 'turn/start', data: { turn: 1 }, time: 1000 })

    // T03：模型思考、没有 cua_run_code 在执行时，用户输入也要闩锁（只阻止后续动作，不 cancel）
    __overlayTest.handleOverlayEvent('REAL_INPUT 123456789 10000000', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(h.cancelCalls, [], '没有 cua 在执行时不应因为 INPUT_IDLE 取消 turn')
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), true, 'thinking/无动作时也应闩锁，阻止后续动作')
    // 用户新消息清锁，再继续后面的 cua-in-flight 场景
    emit('s-test', { type: 'user/message', data: { source: { kind: 'user' } }, time: 1500 })
    assert.equal(__overlayTest.interruptGate.isLatched('s-test'), false)

    let release = null
    const held = new Promise((r) => { release = r })
    const executeNext = async () => { await held; return 'cua-done' }
    const execPromise = h.handlers.get('tools/execute')[0]({ name: 'cua_run_code', agent: { id: 's-test' } }, executeNext)

    // cua 正在执行；INPUT_IDLE 0 → 应该置闩锁 + cancel owner
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    __overlayTest.handleOverlayEvent('INPUT_IDLE 0', null)
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(h.cancelCalls, ['s-test'], 'INPUT_IDLE 应该只触发一次 sessionController.cancel(owner)')

    const pre = h.handlers.get('tools/pre-execute')[0]
    const denied = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(denied?.kind, 'deny', '已闩锁时 cua_run_code 应被直接拒绝')
    assert.match(String(denied.reason), /本轮已被用户停止\/接管/)

    // 其他工具/其他会话不受影响（守卫只拒 cua_run_code）
    const otherTool = await pre({ name: 'screen_look', agent: { id: 's-test' } }, async () => 'NEXT')
    assert.equal(otherTool, 'NEXT')

    // 新用户消息清锁 → pre-execute 走原来的 overlay 未运行分支 → next()
    emit('s-test', { type: 'user/message', data: { source: { kind: 'user' } }, time: 2000 })
    const allowed = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(allowed, 'NEXT', '用户新消息应解锁')

    // 全停：stopFromOverlay 先置锁再 cancel
    await __overlayTest.stopFromOverlay(null)
    assert.ok(h.cancelCalls.length >= 2, 'stopFromOverlay 应调用 cancel')
    const denied2 = await pre({ name: 'cua_run_code', agent: { id: 's-test' }, arguments: {} }, async () => 'NEXT')
    assert.equal(denied2?.kind, 'deny', '全停后 cua_run_code 应被拒')

    release()
    await execPromise
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

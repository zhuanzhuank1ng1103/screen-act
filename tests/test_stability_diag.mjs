import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 把诊断 trace 落盘指到临时文件，避免污染真实的 t03-live-trace.jsonl。
const file = join(mkdtempSync(join(tmpdir(), 'screen-act-stabdiag-')), 'trace.jsonl')
process.env.SCREEN_ACT_T03_TRACE = file

const { apply, __overlayTest } = await import('../index.js')
const trace = await import('../lib/takeover-trace.mjs')
const overlay = await import('../lib/overlay.mjs')

function makeCtx() {
  const handlers = new Map(), cleanups = [], tools = new Map(), cancelCalls = []
  const services = { sessionController: { cancel: async ({ sessionId }) => { cancelCalls.push(sessionId); return true }, list: async () => ({ items: [] }) } }
  const ctx = {
    on(name, fn) { const a = handlers.get(name) || []; a.push(fn); handlers.set(name, a); return () => { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1) } },
    effect(fn) { const r = fn(); if (typeof r === 'function') cleanups.push(r) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(n) { return services[n] },
  }
  return { ctx, handlers, cleanups, tools, cancelCalls }
}

test('S2: stopFromOverlay 的闩锁也写 trace（path=stop-overlay）', async () => {
  trace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-stop', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('s-stop', { type: 'turn/start', data: { turn: 1 }, time: 1 })
    await __overlayTest.stopFromOverlay(null)
    emit('s-stop', { type: 'turn/end', data: { reason: { kind: 'aborted' } }, time: 2 })
    await new Promise((r) => setTimeout(r, 30))
    const recs = readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse).filter((r) => r.kind === 't03-takeover-trace')
    assert.ok(recs.length >= 1, 'stop-overlay 应写出一条 trace')
    const r = recs[recs.length - 1]
    assert.equal(r.path, 'stop-overlay')
    assert.equal(r.reason, 'stop')
    assert.ok(r.tLatchNs > 0 && r.tCancelNs > 0 && r.tAbortNs > 0)
    assert.ok(r.tInputNs === null, 'stop 未经 REAL_INPUT，tInput 应为 null')
    assert.ok(h.cancelCalls.includes('s-stop'), 'stopFromOverlay 应调用 cancel')
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('S3: stopFromOverlay 后状态快照显示 latched=true，新用户消息后 false', async () => {
  trace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-state', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('s-state', { type: 'turn/start', data: { turn: 1 }, time: 1 })
    await __overlayTest.stopFromOverlay(null)
    // 没有暴露 interruptGate 的 getter，状态可通过 screen_act_check 的检查项观察；这里用"新用户消息后再调 pre-execute 不被拒"间接验证解锁会清锁。
    emit('s-state', { type: 'user/message', data: { source: { kind: 'user' } }, time: 2 })
    const pre = h.handlers.get('tools/pre-execute')[0]
    const allowed = await pre({ name: 'cua_run_code', agent: { id: 's-state' }, arguments: {} }, async () => 'NEXT')
    assert.equal(allowed, 'NEXT', '新用户消息应清锁，cua_run_code 不应再被拒')
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('S2: aborted 时仍有闩锁但无 trace → 写 t03-orphan-abort', async () => {
  trace.resetAll()
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-or', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('s-or', { type: 'turn/start', data: { turn: 1 }, time: 1 })
    __overlayTest.interruptGate.latch('s-or', 'user-input')
    trace.latch('s-or', 'user-input', 'test-no-cancel')
    emit('s-or', { type: 'turn/end', data: { reason: { kind: 'aborted' } }, time: 2 })
    await new Promise((r) => setTimeout(r, 20))
    const recs = readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse)
      .filter((r) => r.kind === 't03-orphan-abort' && r.sessionId === 's-or')
    assert.equal(recs.length, 1)
    assert.equal(recs[0].abortKind, 'aborted')
    assert.equal(recs[0].hadActiveTrace, true)
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('恢复路径：stop 清空排队消息（解锁后不补发），连续 3 次 stop→unlock 状态一致', async () => {
  trace.resetAll()
  const h = makeCtx()
  const sc = h.ctx.get('sessionController')
  let queue = []
  sc.state = async () => ({ queue })
  sc.updateQueue = async ({ itemId }) => { queue = queue.filter((x) => x.id !== itemId) }
  apply(h.ctx, { ownerSessionId: 's-rec', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    const pre = h.handlers.get('tools/pre-execute')[0]
    for (let i = 0; i < 3; i++) {
      emit('s-rec', { type: 'turn/start', data: { turn: i + 1 }, time: 1 + i })
      queue = [{ id: `q-${i}-a` }, { id: `q-${i}-b` }]
      await __overlayTest.stopFromOverlay(null)
      assert.equal(queue.length, 0, 'stop 之后队列里的旧消息应被清空（不会解锁后补发）')
      emit('s-rec', { type: 'turn/end', data: { reason: { kind: 'aborted' } }, time: 2 + i })
      emit('s-rec', { type: 'user/message', data: { source: { kind: 'user' } }, time: 3 + i })
      const allowed = await pre({ name: 'cua_run_code', agent: { id: 's-rec' }, arguments: {} }, async () => 'NEXT')
      assert.equal(allowed, 'NEXT', `第 ${i + 1} 次 stop 后新用户消息应解锁`)
    }
    const recs = readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse)
      .filter((r) => r.kind === 't03-takeover-trace' && r.sessionId === 's-rec' && r.path === 'stop-overlay')
    assert.equal(recs.length, 3, '连续 3 次停止应各有 1 条 stop-overlay trace')
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

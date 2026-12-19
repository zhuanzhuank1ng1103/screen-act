import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// T05 可信完成回执：等 owner 空闲→只读一次回执；不 sc.prompt、不新开模型回合；取消不伪装完成。
// 测试的回执写到临时目录，别污染真实证据文件 bench/e2e/results/t05-receipts.jsonl。
process.env.SCREEN_ACT_T05_RECEIPTS_DIR = mkdtempSync(join(tmpdir(), 'screen-act-t05-receipts-'))
const { apply, __overlayTest } = await import('../index.js')

function makeCtx() {
  const handlers = new Map(), cleanups = [], tools = new Map()
  const promptCalls = []
  const sc = {
    create: async () => ({ sessionId: 'bg-session-1' }),
    prompt: async (req) => { promptCalls.push(req); return true },
    list: async () => ({ items: [] }),
    state: async () => ({ running: false, queue: [] }),
    cancel: async () => true,
  }
  const ctx = {
    on(name, fn) { const a = handlers.get(name) || []; a.push(fn); handlers.set(name, a); return () => { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1) } },
    effect(fn) { const r = fn(); if (typeof r === 'function') cleanups.push(r) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(n) { return n === 'sessionController' ? sc : undefined },
  }
  return { ctx, handlers, cleanups, tools, sc, promptCalls }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('T05: 后台完成→owner 忙时不发→空闲后只发一次回执，不新增模型回合', async () => {
  __overlayTest.backgroundTasks.clear()
  const h = makeCtx()
  let ownerBusy = true
  h.sc.state = async () => ({ running: ownerBusy, queue: [] })
  apply(h.ctx, { ownerSessionId: 'owner-1', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const bg = h.tools.get('screen_act_background')
    const start = await bg.execute({ action: 'start', text: '生成一个文件' })
    assert.equal(start.ok, true)
    assert.equal(h.promptCalls.length, 1, '只有派活那一次 prompt')

    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('bg-session-1', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '结果：已生成文件 BENCH-OK' }] } } })
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    const rec = __overlayTest.backgroundTasks.get('bg-session-1')
    assert.equal(rec.status, 'done')
    await sleep(200)
    assert.equal(rec.receiptDelivered, undefined, 'owner 还在忙时不能发回执')
    ownerBusy = false
    await sleep(700)
    assert.equal(rec.receiptDelivered, true, 'owner 空闲后应发回执')
    assert.equal(rec.receipt.status, 'done')
    assert.equal(rec.receipt.verified, false)
    assert.match(rec.receipt.text, /未验证/)
    assert.match(rec.receipt.text, /bg-/)
    assert.equal(h.promptCalls.length, 1, '发回执不得再调 prompt / 不得新起模型回合')

    const firstDeliveredAt = rec.receipt.deliveredAt
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    await sleep(100)
    assert.equal(rec.receipt.deliveredAt, firstDeliveredAt, '重复 turn/end 不得重复回执')
    assert.equal(h.promptCalls.length, 1)
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('T05: 后台被取消 → 回执写“已停止”，不伪装完成', async () => {
  __overlayTest.backgroundTasks.clear()
  const h = makeCtx()
  h.sc.state = async () => ({ running: false, queue: [] })
  apply(h.ctx, { ownerSessionId: 'owner-2', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const bg = h.tools.get('screen_act_background')
    await bg.execute({ action: 'start', text: '长任务' })
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'aborted' } } })
    const rec = __overlayTest.backgroundTasks.get('bg-session-1')
    await sleep(400)
    assert.equal(rec.status, 'cancelled')
    assert.equal(rec.receiptDelivered, true)
    assert.equal(rec.receipt.status, 'cancelled')
    assert.match(rec.receipt.text, /已停止/)
    assert.doesNotMatch(rec.receipt.title, /完成/)
    assert.equal(h.promptCalls.length, 1)
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('T05: recordBackgroundEvidence(verified:true) → 回执 verified=true / 已验证；无证据保持未验证', async () => {
  __overlayTest.backgroundTasks.clear()
  const h = makeCtx()
  h.sc.state = async () => ({ running: false, queue: [] })
  apply(h.ctx, { ownerSessionId: 'owner-3', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const bg = h.tools.get('screen_act_background')
    await bg.execute({ action: 'start', text: '生成文件并验证' })
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('bg-session-1', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'file written' }] } } })
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    const ev = __overlayTest.recordBackgroundEvidence('bg-session-1', { verified: true, verifiedBy: 'file-check', detail: 'out.txt exists' })
    assert.equal(ev.ok, true)
    await sleep(400)
    const rec = __overlayTest.backgroundTasks.get('bg-session-1')
    assert.equal(rec.receipt.verified, true)
    assert.equal(rec.receipt.verifiedBy, 'file-check')
    assert.match(rec.receipt.text, /已验证/)
    assert.doesNotMatch(rec.receipt.text, /未验证/)
  } finally { for (const c of h.cleanups) { try { c() } catch { } } }
})

test('T05 v2: start 带 verifyPath/verifyContains → 插件读文件独立检查 → verified=true (file-check)', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'screen-act-t05-verify-'))
  const file = join(dir, 'out.txt')
  writeFileSync(file, 'BENCH-OK from background task')
  __overlayTest.backgroundTasks.clear()
  const h = makeCtx()
  h.sc.state = async () => ({ running: false, queue: [] })
  apply(h.ctx, { ownerSessionId: 'owner-v1', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const bg = h.tools.get('screen_act_background')
    const r = await bg.execute({ action: 'start', text: '写 out.txt', verifyPath: file, verifyContains: 'BENCH-OK' })
    assert.equal(r.ok, true)
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('bg-session-1', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'done' }] } } })
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    await sleep(300)
    const rec = __overlayTest.backgroundTasks.get('bg-session-1')
    assert.equal(rec.receipt.verified, true, '文件存在且含指定文本 → 回执 verified=true')
    assert.equal(rec.receipt.verifiedBy, 'file-check')
    assert.match(rec.receipt.text, /已验证/)
    assert.doesNotMatch(rec.receipt.text, /未验证/)
    assert.equal(rec.evidence.verified, true)
    assert.match(String(rec.evidence.detail), /含指定文本/)
    assert.equal(h.promptCalls.length, 1, '验证不新起模型回合')
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    try { rmSync(dir, { recursive: true, force: true }) } catch { }
  }
})

test('T05 v2: verifyPath 文件不存在 → verified 保持 false（证据 detail 说明），不伪称已验证', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'screen-act-t05-missing-'))
  const file = join(dir, 'missing.txt')
  __overlayTest.backgroundTasks.clear()
  const h = makeCtx()
  h.sc.state = async () => ({ running: false, queue: [] })
  apply(h.ctx, { ownerSessionId: 'owner-v2', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const bg = h.tools.get('screen_act_background')
    await bg.execute({ action: 'start', text: '写 missing.txt', verifyPath: file })
    const emit = (sid, ev) => h.handlers.get('session/event')[0]({ id: sid }, ev)
    emit('bg-session-1', { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    await sleep(300)
    const rec = __overlayTest.backgroundTasks.get('bg-session-1')
    assert.equal(rec.receipt.verified, false)
    assert.match(rec.receipt.text, /未验证/)
    assert.equal(rec.evidence.verified, false)
    assert.match(String(rec.evidence.detail), /检查失败|不存在/i)
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
    try { rmSync(dir, { recursive: true, force: true }) } catch { }
  }
})

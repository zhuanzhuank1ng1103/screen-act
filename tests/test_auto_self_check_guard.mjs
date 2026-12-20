import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply } from '../index.js'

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
  return { ctx, cleanups }
}

test('auto self-check: test-runner apply() must not schedule the 3s production timer', () => {
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test should set NODE_TEST_CONTEXT')
  const realSetTimeout = globalThis.setTimeout
  let scheduled3000 = 0
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (ms === 3000) scheduled3000++
    return realSetTimeout(fn, ms, ...args)
  }
  const h = makeCtx()
  try {
    apply(h.ctx, { ownerSessionId: 's-auto-check-guard', autoStart: false, voiceEnabled: false, takeoverGuard: true })
    assert.equal(scheduled3000, 0, 'fake-ctx tests must not leave a 3s auto self-check behind')
  } finally {
    globalThis.setTimeout = realSetTimeout
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

test('auto self-check: cleanup clears the timer and late async callbacks cannot spawn overlays', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const lf = idx.replace(/\r\n/g, '\n')
  assert.ok(idx.includes('let autoSelfCheckTimer = null'))
  assert.ok(idx.includes('if (process.env.NODE_TEST_CONTEXT) return'))
  assert.ok(idx.includes('if (!readUiConfig().autoStart) return'))
  assert.ok(idx.includes('autoSelfCheckTimer = setTimeout(async () => {'))
  assert.ok(idx.includes('if (autoSelfCheckTimer) { clearTimeout(autoSelfCheckTimer); autoSelfCheckTimer = null }'))
  assert.ok(lf.includes('autoSelfCheckTimer = null\n    if (!screenHostCtx) return'))
  assert.ok(lf.includes('// 插件已卸载/重载，或测试 cleanup 之后，迟到的异步回调不能再拉起 overlay。\n    if (!screenHostCtx) return'))
})

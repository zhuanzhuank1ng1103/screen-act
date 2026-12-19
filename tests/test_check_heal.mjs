import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ocrModelBytes } from '../lib/ocr.mjs'

// 「设置页自检说 CUA 黄」修复的回归测试。
// 现象：会话内 screen_act_check 能拿到 exec.agent → cua ok；设置页走 HTTP（exec=null）→ checkAgent=null → 黄。
// 修法：runSelfCheck 在拿到 agent 时把 cua_run_code 的可用性记成证据；exec=null 时读证据。
process.env.SCREEN_ACT_EVIDENCE_DIR = mkdtempSync(join(tmpdir(), 'screen-act-cua-evidence-'))
const { apply, __overlayTest } = await import('../index.js')

function makeCtx() {
  const handlers = new Map()
  const cleanups = []
  const tools = new Map()
  const services = {
    sessionController: { list: async () => ({ items: [{ sessionId: 's-test', title: 'test' }] }) },
  }
  const toolsApi = {
    register(t) { tools.set(t.name, t); return () => tools.delete(t.name) },
    get(name, scope) { return name === 'cua_run_code' && scope && scope.id === 's-test' ? { name } : undefined },
    getAll() { return [...tools.values()] },
  }
  const ctx = {
    on(name, fn) {
      const arr = handlers.get(name) || []
      arr.push(fn)
      handlers.set(name, arr)
      return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) }
    },
    effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
    tools: toolsApi,
    get(name) { return services[name] },
  }
  return { ctx, handlers, cleanups, tools }
}

test('cua 证据：screen_act_check 确认 CUA 后，设置页自检（exec=null）也显示 ok', async (t) => {
  if (await ocrModelBytes() < 30000000) { t.skip('OCR 模型未下载（先一键部署）'); return }
  const h = makeCtx()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const check = h.tools.get('screen_act_check')
    const r = await check.execute({}, { agent: { id: 's-test' } })
    assert.match(r.text, /官方电脑操控 \(CUA\)：cua_run_code 工具可用/)
    // 设置页 HTTP 自检 = exec 为 null；没有 ownerAgent 的第一次确认时应靠刚写下的证据。
    const report = await __overlayTest.runSelfCheck(null)
    const cua = (report.checks || []).find((c) => c.id === 'cua')
    assert.ok(cua, '应有 cua 检查项')
    assert.equal(cua.status, 'ok', '同会话内已确认 CUA 可用时，设置页自检不应再黄：' + cua.detail)
    // 模拟重载：ownerAgent/lastCuaCheck 清空后，应读落盘证据（仍 ok）。
    __overlayTest.forgetCuaCheckState()
    const report2 = await __overlayTest.runSelfCheck(null)
    const cua2 = (report2.checks || []).find((c) => c.id === 'cua')
    assert.equal(cua2.status, 'ok')
    assert.match(cua2.detail, /最近一次会话内自检确认/)
  } finally {
    for (const c of h.cleanups) { try { c() } catch { } }
  }
})

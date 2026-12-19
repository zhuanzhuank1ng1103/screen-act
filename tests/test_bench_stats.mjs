import test from 'node:test'
import assert from 'node:assert/strict'
import { percentile, summarize, summarizeRuns, formatSummary, RUN_METRICS } from '../bench/e2e/stats.mjs'
import { deriveTurns } from '../bench/e2e/session-log.mjs'
import { buildTrialRecord } from '../bench/e2e/record-from-session.mjs'

test('bench percentile: nearest-rank 定义 + 缺失值不计', () => {
  assert.equal(percentile([], 50), null)
  assert.equal(percentile([42], 50), 42)
  const xs = Array.from({ length: 20 }, (_, i) => i + 1)
  assert.equal(percentile(xs, 50), 10)
  assert.equal(percentile(xs, 95), 19)
  assert.equal(percentile([1, null, undefined, NaN, 3, 2], 50), 2)
  assert.throws(() => percentile([1], 101), RangeError)
})

test('bench summarize: n / p50 / p95 / mean 保留到可读精度', () => {
  const s = summarize([100, 200, 300, 400])
  assert.deepEqual({ n: s.n, p50: s.p50, p95: s.p95, min: s.min, max: s.max, mean: s.mean }, { n: 4, p50: 200, p95: 400, min: 100, max: 400, mean: 250 })
  assert.equal(summarize([]).n, 0)
})

test('bench summarizeRuns: 成功率只算 boolean，null 不参与；计时缺失不补 0', () => {
  const runs = [
    { task: 'a', success: true, durationMs: 100, firstActionMs: 20 },
    { task: 'a', success: false, durationMs: 200, firstActionMs: null },
    { task: 'b', success: null, durationMs: 300 },
  ]
  const s = summarizeRuns(runs)
  assert.equal(s.n, 3)
  assert.equal(s.success.n, 2)
  assert.equal(s.success.ok, 1)
  assert.equal(s.success.rate, 0.5)
  assert.equal(s.metrics.durationMs.p50, 200)
  assert.equal(s.metrics.firstActionMs.n, 1)
  assert.equal(s.metrics.firstActionMs.p50, 20)
  assert.equal(s.metrics.firstActionMs.p95, 20)
  assert.equal(s.byTask.a.n, 2)
  assert.equal(s.byTask.a.success.rate, 0.5)
  assert.equal(s.byTask.b.success.rate, null)
  assert.throws(() => summarizeRuns([{ task: 'x', success: 'yes' }]), TypeError)
  const md = formatSummary(s, { metrics: ['durationMs', 'firstActionMs'] })
  assert.match(md, /n = 3/)
  assert.match(md, /\| durationMs \| 3 \| 200 \| 300 \|/)
  assert.equal(RUN_METRICS.includes('firstActionMs'), true)
})

function ev(seq, time, type, data = {}) { return { seq, time, type, data } }

test('session-log deriveTurns: token/调用数/首次活动时间按 turn 聚合；推不出的写 null', () => {
  const events = [
    ev(1, 1000, 'turn/start', { turn: 1 }),
    ev(2, 1100, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我看看' }] }),
    ev(3, 1200, 'assistant/message', { turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 300 }, message: { content: [{ type: 'text', text: '好' }] } }),
    ev(4, 1300, 'tool/call', { name: 'cua_run_code', callId: 'c1', arguments: '{"a":1}' }),
    ev(5, 1400, 'tool/result', { message: { isError: true, toolCallId: 'c1', content: [{ type: 'text', text: 'bad' }] } }),
    ev(6, 1500, 'assistant/message', { turn: 1, step: 2, usage: { inputTokens: 50, outputTokens: 10 }, message: { content: [{ type: 'text', text: '好了' }, { type: 'image', attachment: { bytes: 1234 } }] } }),
    ev(7, 1600, 'tool/call', { name: 'screen_look' }),
    ev(8, 2000, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    ev(9, 3000, 'turn/start', { turn: 2 }),
    ev(10, 3100, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: '第二个任务' }] }),
    ev(11, 3200, 'assistant/message', { turn: 2, step: 1, usage: { inputTokens: 1, outputTokens: 2 }, message: { content: [{ type: 'text', text: 'ok' }] } }),
    ev(12, 3300, 'turn/end', { turn: 2, reason: { kind: 'aborted' } }),
  ]
  const [a, b] = deriveTurns(events)
  assert.equal(a.task, '帮我看看')
  assert.equal(a.outcome, 'completed')
  assert.equal(a.durationMs, 1000)
  assert.equal(a.firstFeedbackMs, 100) // 1200 - 1100
  assert.equal(a.firstAssistantMs, 100)
  assert.equal(a.firstToolCallMs, 200)
  assert.equal(a.firstCuaCallMs, 200)
  assert.equal(a.firstActionMs, null)
  assert.equal(a.success, null)
  assert.equal(a.verifiedMs, null)
  assert.equal(a.modelCalls, 2)
  assert.equal(a.toolCalls, 2)
  assert.equal(a.cuaCalls, 1)
  assert.equal(a.inputTokens, 150)
  assert.equal(a.outputTokens, 30)
  assert.equal(a.cacheReadTokens, 300)
  assert.equal(a.toolErrors, 1)
  assert.equal(a.imageBlocks, 1)
  assert.equal(a.imageBytes, 1234)
  assert.equal(a.tools.cua_run_code, 1)
  assert.equal(a.retries, 0)
  assert.equal(b.task, '第二个任务')
  assert.equal(b.outcome, 'aborted')
  assert.equal(b.firstCuaCallMs, null)
})

test('session-log deriveTurns: subagent 的 agent-message 也能当 turn 的输入', () => {
  const events = [
    ev(1, 1000, 'turn/start', { turn: 1 }),
    ev(2, 1100, 'user/message', { source: { kind: 'agent-message' }, content: [{ type: 'text', text: '子任务' }] }),
    ev(3, 1400, 'assistant/message', { turn: 1, step: 1, usage: { inputTokens: 1, outputTokens: 1 }, message: { content: [{ type: 'text', text: '好' }] } }),
    ev(4, 2000, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
  ]
  const [r] = deriveTurns(events)
  assert.equal(r.task, '子任务')
  assert.equal(r.firstFeedbackMs, 300)
  assert.equal(r.firstAssistantMs, 300)
})

test('session-log retries: 同一 turn 内，错误结果之后再次发出同名同参数调用才算重试', () => {
  const events = [
    ev(1, 1000, 'turn/start', { turn: 1 }),
    ev(2, 1100, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: 'x' }] }),
    ev(3, 1200, 'tool/call', { name: 'cua_run_code', callId: 'c1', arguments: '{"a":1}' }),
    ev(4, 1300, 'tool/result', { message: { isError: true, toolCallId: 'c1', content: [] } }),
    ev(5, 1400, 'tool/call', { name: 'cua_run_code', callId: 'c2', arguments: '{"a":1}' }),
    ev(6, 1500, 'tool/result', { message: { isError: false, toolCallId: 'c2', content: [] } }),
    ev(7, 1600, 'tool/call', { name: 'cua_run_code', callId: 'c3', arguments: '{"a":2}' }),
    ev(8, 1700, 'tool/result', { message: { isError: false, toolCallId: 'c3', content: [] } }),
    ev(9, 2000, 'turn/end', { reason: { kind: 'completed' } }),
  ]
  const [r] = deriveTurns(events)
  assert.equal(r.toolCalls, 3)
  assert.equal(r.toolErrors, 1)
  assert.equal(r.retries, 1)
})

test('buildTrialRecord: success 必须有独立校验依据；数值可覆盖', () => {
  const turn = { task: 'x', turn: 1, success: null, durationMs: 100, verifiedMs: null, firstActionMs: null, retries: null }
  assert.throws(() => buildTrialRecord(turn, { success: true }), /verified-by/)
  const r = buildTrialRecord(turn, { success: true, verifiedBy: 'file bytes', verifiedMs: 80, firstActionMs: 40, retries: 0 })
  assert.equal(r.success, true)
  assert.equal(r.verifiedBy, 'file bytes')
  assert.equal(r.verifiedMs, 80)
  assert.equal(r.firstActionMs, 40)
  assert.equal(r.retries, 0)
  assert.equal(buildTrialRecord(turn, { success: null }).success, null)
})

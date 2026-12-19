import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// takeover-trace 的默认落盘是真实 bench 结果文件；测试前把它指向临时文件。
const dir = mkdtempSync(join(tmpdir(), 'screen-act-takeover-trace-'))
const file = join(dir, 'trace.jsonl')
process.env.SCREEN_ACT_T03_TRACE = file
const trace = await import('../lib/takeover-trace.mjs')

test('takeover-trace: finalize 后释放 active，同一进程能连续写多条 trace', () => {
  trace.resetAll()
  trace.noteRealInput(1_000_000, 10_000_000)
  const a = trace.latch('s1', 'user-input')
  assert.ok(a && a.path === 'overlay-input')
  trace.feedback(); trace.cancel(); trace.abort('aborted')
  assert.equal(trace.current(), null, 'after abort active must be released')

  trace.noteRealInput(2_000_000, 10_000_000)
  const b = trace.latch('s1', 'user-input', 'overlay-input')
  assert.ok(b && b.tCancelNs === null, 'second latch must be a fresh object, not the old record')
  trace.feedback(); trace.cancel(); trace.abort('aborted')

  const recs = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(JSON.parse).filter((r) => r.kind === 't03-takeover-trace')
  assert.equal(recs.length, 2, '两条记录都应写盘')
  assert.equal(recs[0].seq, 1); assert.equal(recs[1].seq, 2)
  assert.ok(recs[1].latchMinusInputMs !== null)
  assert.equal(recs[1].cuaAfterLatch, 0)
})

test('takeover-trace: pre-execute-deny 路径无 cancel 时 abortMinusCancel 为 null', () => {
  trace.resetAll()
  trace.noteRealInput(3_000_000, 10_000_000)
  trace.latch('s2', 'user-input', 'pre-execute-deny')
  trace.feedback(); trace.abort('pre-execute-deny')
  const recs = trace.snapshot()
  assert.equal(recs.length, 1)
  assert.equal(recs[0].path, 'pre-execute-deny')
  assert.equal(recs[0].tCancelNs, null)
  assert.equal(recs[0].abortMinusCancelMs, null)
})

test('takeover-trace: status 包含上次输入/latch 时间与最近 trace', () => {
  trace.resetAll()
  trace.noteRealInput(4_000_000, 10_000_000)
  trace.latch('s3', 'stop', 'stop-overlay')
  trace.feedback(); trace.cancel(); trace.abort('aborted')
  const st = trace.status()
  assert.ok(st.lastInputAt); assert.ok(st.lastLatchAt)
  assert.equal(st.traces, 1)
  assert.equal(st.lastTrace.path, 'stop-overlay')
})

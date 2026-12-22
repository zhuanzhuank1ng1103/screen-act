// Tests for the own-loop task-phase mapping (P2). Pure logic; no overlay/window needed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PHASE, PHASE_TO_LOOK, PHASE_TTL, phaseForAct, screenActionOutcome, safeTaskLabel, phaseBubbleText, createPhaseController } from '../lib/task-phase.mjs'

test('task phase: screen_action acts map to 看/动/等', () => {
  for (const a of ['observe', 'screenshot']) assert.equal(phaseForAct(a), 'seeing')
  for (const a of ['invoke', 'setvalue', 'click', 'type', 'key', 'scroll', 'drag']) assert.equal(phaseForAct(a), 'acting')
  assert.equal(phaseForAct('wait'), 'waiting')
  assert.equal(phaseForAct('unknown-act'), 'acting') // operations by default
  for (const p of ['seeing', 'acting', 'waiting', 'done', 'error']) {
    assert.ok(PHASE_TO_LOOK[p], 'look mode for ' + p)
    assert.ok(PHASE_TTL[p] > 0, 'ttl for ' + p)
  }
  assert.equal(PHASE_TO_LOOK.seeing, 'OCR')
  assert.equal(PHASE_TO_LOOK.acting, 'NATIVE')
  assert.equal(PHASE_TO_LOOK.error, 'TAKEOVER')
})

test('task phase: outcome classification handles accepted failure text and isError', () => {
  assert.deepEqual(screenActionOutcome({ kind: 'accept', content: [{ type: 'text', text: 'UIA 观察 · 窗口 "X"' }] }, {}), { ok: true })
  assert.deepEqual(screenActionOutcome({ kind: 'accept', content: [{ type: 'text', text: 'screen_action 失败 · act=invoke · error=element-not-found\n详情：no' }] }, {}), { ok: false, error: 'element-not-found' })
  assert.deepEqual(screenActionOutcome({ kind: 'accept', content: [] }, { isError: true }), { ok: false, error: 'tool-error' })
  assert.deepEqual(screenActionOutcome({ kind: 'deny', reason: 'x' }, {}), { ok: false, error: 'tool-error' })
})

test('task phase: labels are trimmed/truncated and bubble copy never echoes typed value', () => {
  assert.equal(safeTaskLabel('  T03SceneWPF\n ', 24), 'T03SceneWPF')
  assert.equal(Array.from(safeTaskLabel('a'.repeat(40), 10)).length, 10)
  assert.ok(safeTaskLabel('a'.repeat(40), 10).endsWith('…'))
  assert.equal(safeTaskLabel(null), '')
  const copy = phaseBubbleText(PHASE.ACTING, { act: 'setvalue', name: '搜索', value: 'secret-password' })
  assert.ok(!copy.includes('secret-password'))
  assert.ok(copy.includes('输入框'))
  assert.ok(phaseBubbleText(PHASE.SEEING, { window: '记事本' }).includes('记事本'))
  assert.ok(phaseBubbleText(PHASE.DONE, {}, { ok: true }).includes('成了'))
  assert.ok(!phaseBubbleText(PHASE.DONE, {}, { ok: true }).includes('任务完成'))
})

test('phase controller: throttle, generation and subscribe/dispose', () => {
  let t = 1000
  const c = createPhaseController({ throttleMs: 180, now: () => t })
  const seen = []
  const off = c.subscribe((e) => seen.push(e.phase + ':' + e.generation))
  assert.equal(c.transition('seeing').changed, true)
  assert.equal(c.transition('seeing'), null) // same phase within throttle
  t += 200
  const renew = c.transition('seeing')
  assert.ok(renew && renew.changed === false) // same phase after throttle renews TTL
  const acting = c.transition('acting')
  assert.equal(acting.changed, true)
  assert.equal(acting.generation, 3)
  assert.deepEqual(seen, ['seeing:1', 'seeing:2', 'acting:3'])
  off()
  c.dispose()
  assert.equal(c.getState().phase, 'idle')
  assert.equal(c.transition('error') !== null, true) // new generation after dispose
  assert.equal(seen.length, 3) // unsubscribed listener no longer sees events
})

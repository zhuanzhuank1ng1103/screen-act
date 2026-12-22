import test from 'node:test'
import assert from 'node:assert/strict'
import { createProgressGuard, normalizeGuardCode } from '../lib/progress-guard.mjs'

test('progress guard: sliding-window repetition nudges at 3/5/8', () => {
  const g = createProgressGuard()
  assert.equal(g.observe('s1', 'a(1)').warning, '')
  assert.equal(g.observe('s1', ' a( 1 ) ').warning, '')
  const at3 = g.observe('s1', 'a(1)')
  assert.equal(at3.consecutive, 3)
  assert.match(at3.warning, /最近 15 次.*出现 3 次/)
  assert.equal(g.observe('s1', 'a(1)').warning, '')
  const at5 = g.observe('s1', 'a(1)')
  assert.equal(at5.consecutive, 5)
  assert.match(at5.warning, /已重复 5 次/)
})

test('progress guard: different program, sessions isolated; non-consecutive repeats still caught', () => {
  const g = createProgressGuard()
  g.observe('s1', 'a'); g.observe('s1', 'a')
  assert.equal(g.observe('s1', 'b').consecutive, 1)
  assert.equal(g.observe('s2', 'b').consecutive, 1)
  assert.equal(g.observe('s1', 'b').consecutive, 2)
  // a,b,a,b,a -> 3 occurrences of a in the window, even though not consecutive
  for (const code of ['a', 'b', 'a', 'b', 'a']) var r = g.observe('s3', code)
  assert.equal(r.consecutive, 1)
  assert.match(r.warning, /出现 3 次/)
})

test('progress guard: same failed action retry warns; success clears failed flag', () => {
  const g = createProgressGuard()
  assert.equal(g.observe('s', 'click(1)', { ok: false }).warning, '')
  const retry = g.observe('s', 'click(1)', { ok: false })
  assert.match(retry.warning, /刚失败过.*原样重试/)
  assert.equal(g.observe('s', 'click(2)', { ok: true }).warning, '')
  assert.equal(g.observe('s', 'click(2)', { ok: false }).warning.includes('刚失败过'), false)
})

test('progress guard: stagnant UI and state cycle warnings', () => {
  const g = createProgressGuard()
  for (let i = 1; i <= 4; i++) assert.equal(g.observe('s', `step${i}`, { stateText: 'tree A' }).warning, '')
  const stagnant = g.observe('s', 'step5', { stateText: 'tree A' })
  assert.match(stagnant.warning, /界面连续 4 次读取都没有变化/)
  const cycle = g.observe('s', 'step5', { stateText: 'tree B' })
  assert.doesNotMatch(cycle.warning, /回到了已经访问过/)
  // Return to A: visited count becomes 2 (first visit count was 4 A observations -> already >=3 actually; use fresh session)
  const g2 = createProgressGuard()
  g2.observe('c', 'a', { stateText: 'A' })
  assert.equal(g2.observe('c', 'b', { stateText: 'B' }).warning, '')
  assert.match(g2.observe('c', 'c', { stateText: 'A' }).warning, /回到了已经访问过的界面状态/)
})

test('progress guard: normalization and empty code', () => {
  assert.equal(normalizeGuardCode('  await  win.click(1)  '), 'await win.click(1)')
  const g = createProgressGuard()
  assert.equal(g.observe('s', '   ').consecutive, 0)
})

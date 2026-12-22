// Regression: a turn/start in another session must not clear a previous test session's trace.
import test from 'node:test'
import assert from 'node:assert/strict'
import { __overlayTest } from '../index.js'

test('turn trace is stored per session and survives another session reset', () => {
  const a = 'trace-test-a'
  const b = 'trace-test-b'
  __overlayTest.traceReset(a)
  __overlayTest.traceReset(b)
  __overlayTest.traceAddForTest(a, 'acting', { act: 'invoke', name: 'WPF CONFIRM', window: 'T03SceneWPF2' }, { ok: true })
  __overlayTest.traceAddForTest(a, 'acting', { act: 'setvalue', window: 'T03SceneWPF2', value: 'should-not-appear' }, { ok: true })
  assert.equal(__overlayTest.traceSnapshot(a).length, 2)
  // another session starts a new turn -> resets only its own trace
  __overlayTest.traceReset(b)
  assert.equal(__overlayTest.traceSnapshot(a).length, 2)
  assert.ok(__overlayTest.traceSnapshot(a).every((x) => !JSON.stringify(x).includes('should-not-appear')), 'trace must not store typed values')
  // a new turn in THIS session clears its own trace
  __overlayTest.traceReset(a)
  assert.equal(__overlayTest.traceSnapshot(a).length, 0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { rememberSuccess, isRemembered, windowMemorySnapshot, resetWindowMemory } from '../unified/window-memory.mjs'

test('window memory: only marks the remembered control of the same window; no persistence', () => {
  resetWindowMemory()
  const a = { type: 'Button', name: '保存', aid: 'save1', x: 1, y: 2, w: 3, h: 4 }
  const b = { type: 'Button', name: '保存', aid: 'save2', x: 10, y: 2, w: 3, h: 4 }
  assert.equal(isRemembered('T03', a), false)
  assert.equal(rememberSuccess('T03', a), true)
  assert.equal(isRemembered('T03', a), true)
  assert.equal(isRemembered('T03', b), false)
  assert.equal(isRemembered('T04', a), false)
  assert.equal(windowMemorySnapshot().length, 1)
  resetWindowMemory()
  assert.equal(isRemembered('T03', a), false)
})

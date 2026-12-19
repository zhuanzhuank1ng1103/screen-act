import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyError } from '../lib/error-classify.mjs'

test('S5 error classify: permission / not_found / read_failed / timeout_or_system / unknown', () => {
  assert.equal(classifyError(new Error('EACCES: permission denied')).kind, 'permission')
  assert.equal(classifyError('没有权限访问该应用').kind, 'permission')
  assert.equal(classifyError('ENOENT: no such file or directory').kind, 'not_found')
  assert.equal(classifyError('找不到窗口 T03ActionClick').kind, 'not_found')
  assert.equal(classifyError('OCR 识别返回空结果').kind, 'read_failed')
  assert.equal(classifyError('screenshot failed to read').kind, 'read_failed')
  assert.equal(classifyError('operation timed out after 30000ms').kind, 'timeout_or_system')
  assert.equal(classifyError('something totally unknown').kind, 'unknown')
  const r = classifyError(new Error('EACCES'))
  assert.ok(r.hint && r.hint.length > 5, 'must give next-step hint')
})

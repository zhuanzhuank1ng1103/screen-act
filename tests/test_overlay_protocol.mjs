import test from 'node:test'
import assert from 'node:assert/strict'
import { OVERLAY_PROTOCOL, parseOverlayHello, checkOverlayHandshake } from '../lib/overlay.mjs'

test('parseOverlayHello: 合法/非法', () => {
  assert.equal(parseOverlayHello('HELLO 1'), 1)
  assert.equal(parseOverlayHello('  HELLO  2  '), 2)
  assert.equal(parseOverlayHello('READY'), null)
  assert.equal(parseOverlayHello('HELLO x'), null)
  assert.equal(parseOverlayHello('HELLO'), null)
  assert.equal(parseOverlayHello(''), null)
  assert.equal(parseOverlayHello(null), null)
})

test('checkOverlayHandshake: 当前协议 ok', () => {
  const r = checkOverlayHandshake('HELLO ' + OVERLAY_PROTOCOL)
  assert.equal(r.ok, true); assert.equal(r.version, OVERLAY_PROTOCOL); assert.equal(r.want, OVERLAY_PROTOCOL)
})

test('checkOverlayHandshake: 版本不匹配（主进程据此走 kill 分支）', () => {
  const r = checkOverlayHandshake('HELLO ' + (OVERLAY_PROTOCOL + 1))
  assert.equal(r.ok, false); assert.equal(r.code, 'version-mismatch'); assert.equal(r.version, OVERLAY_PROTOCOL + 1)
})

test('checkOverlayHandshake: READY 而没有 HELLO → no-hello', () => {
  const r = checkOverlayHandshake('READY')
  assert.equal(r.ok, false); assert.equal(r.code, 'no-hello')
})

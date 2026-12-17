import test from 'node:test'
import assert from 'node:assert/strict'
import { shotPointToScreen } from '../lib/overlay.mjs'

test('1:1 full-screen frame', () => {
  const r = shotPointToScreen({ imageWidth: 2560, imageHeight: 1528, sx: 1280, sy: 764, frameRect: [0, 0, 2560, 1528], windowRect: [0, 0, 2560, 1528] })
  assert.equal(r.x, 1280); assert.equal(r.y, 764); assert.equal(r.scaleX, 1); assert.equal(r.scaleY, 1)
})

test('150% DPI: screenshot is logical pixels', () => {
  const r = shotPointToScreen({ imageWidth: 1707, imageHeight: 1019, sx: 853, sy: 509, frameRect: [0, 0, 2560, 1528], windowRect: [0, 0, 2560, 1528] })
  assert.equal(r.x, 1279); assert.equal(r.y, 763)
  assert.ok(Math.abs(r.scaleX - 1707 / 2560) < 1e-9)
})

test('offset window frame', () => {
  const r = shotPointToScreen({ imageWidth: 800, imageHeight: 600, sx: 400, sy: 300, frameRect: [100, 50, 800, 600], windowRect: [100, 50, 800, 600] })
  assert.equal(r.x, 500); assert.equal(r.y, 350)
})

test('screenshot at 2x frame size', () => {
  const r = shotPointToScreen({ imageWidth: 1600, imageHeight: 1200, sx: 800, sy: 600, frameRect: [100, 50, 800, 600], windowRect: [100, 50, 800, 600] })
  assert.equal(r.x, 500); assert.equal(r.y, 350); assert.equal(r.scaleX, 2)
})

test('legacy fallback: UIA inflated by 11px border', () => {
  const r = shotPointToScreen({ imageWidth: 2560, imageHeight: 1528, sx: 1280, sy: 764, frameRect: null, windowRect: [-11, -11, 2582, 1550] })
  assert.equal(r.x, 1280); assert.equal(r.y, 764)
})

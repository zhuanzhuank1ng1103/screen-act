import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PHASE_TO_LOOK, lookShouldCoexist } from '../lib/task-phase.mjs'

test('done phase maps to a real DONE halo mode (not removed HINT) and inner-ring coexist rules', () => {
  assert.equal(PHASE_TO_LOOK.done, 'DONE')
  const overlay = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.ok(overlay.includes('lookMode == "DONE"'), 'Overlay LOOK must accept DONE')
  const glow = readFileSync(new URL('../lib/overlay/LookGlowForm.cs', import.meta.url), 'utf8')
  assert.ok(glow.includes('string.Equals(mode, "done"'), 'LookGlowForm must colour the done mode')
  assert.equal(lookShouldCoexist(false, 0, 1000), false, 'no cua, no own highlight -> outer ring')
  assert.equal(lookShouldCoexist(true, 0, 1000), true, 'official CUA active -> inner ring')
  assert.equal(lookShouldCoexist(false, 1500, 1000), true, 'own target/candidate highlight -> inner ring')
  assert.equal(lookShouldCoexist(false, 900, 1000), false, 'own highlight expired -> outer ring again')
})

test('drawer open: prompt bubbles still show beside companion and avoid the drawer rect', () => {
  const src = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.ok(src.includes('bool drawerBubble = drawerOpen && (manualStatus || toastOn || saying)'), 'prompt bubble allowed while drawer open')
  assert.ok(src.includes('float wrapW = 300f;'), 'bubble wraps narrower when drawer is open')
  assert.ok(src.includes('drawerRect.Right + 6f'), 'bubble is pushed out of the drawer rect')
})

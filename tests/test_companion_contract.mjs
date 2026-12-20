import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const MODERN = ['cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth']
const BASE5 = ['neutral', 'happy', 'thinking', 'surprised', 'grateful']
const SPECIAL3 = ['sleepy', 'curious', 'shy']
const BLINKS = ['blink1', 'blink2', 'blink3', 'blinkhalf', 'blinkclosed']

test('modern companion contract: every shape has 5 base + 3 special + 5 blink frames', () => {
  for (const shape of MODERN) {
    for (const mood of [...BASE5, ...SPECIAL3]) {
      for (const ext of ['svg', 'png']) {
        assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${mood}.${ext}`, root)),
          `missing companion-${shape}-${mood}.${ext}`)
      }
    }
    for (const b of BLINKS) {
      for (const ext of ['svg', 'png']) {
        assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${b}.${ext}`, root)),
          `missing companion-${shape}-${b}.${ext}`)
      }
    }
  }
})

test('V2 three special expressions are wired: pet uses shy, drag uses curious, host sends special moods to V2 too', () => {
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('else if (t < 780) { moodOverride = "shy"; }'), 'V2 pet should reach shy')
  assert.ok(cs.includes('else if (!IsV3ShapeKey(cfgCompanionShape)) moodOverride = "curious";'), 'V2 drag should reach curious')
  const idx = read('index.js')
  assert.ok(idx.includes("setCompanionMood('curious', 1200)"))
  assert.ok(idx.includes("else if (MODERN_COMPANION_SHAPES.has(readUiConfig().companionShape)) {"))
  assert.equal(idx.includes('V3_COMPANION_SHAPES'), false, 'special mood triggers should not be V3-only any more')
})

test('V2 fixed five + blink are untouched by the special-expression builder (guard)', () => {
  const s = read('scripts/build-v2-special.mjs')
  assert.ok(s.includes("companion-${shape}-neutral.svg"))
  for (const m of SPECIAL3) assert.ok(s.includes(`'${m}'`))
  // builder only writes the three special moods, never the five base moods or blink frames
  for (const m of [...BASE5, ...BLINKS]) assert.equal(s.includes(`'${m}'`), false, `builder should not write ${m}`)
})

test('V2 emotion symbols were redrawn (7 hand-drawn sticker symbols, not the old emoji files)', () => {
  for (const k of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious', 'shy']) {
    for (const ext of ['png', 'svg']) {
      assert.ok(existsSync(new URL(`lib/overlay/assets/emotion-${k}.${ext}`, root)), `missing emotion-${k}.${ext}`)
    }
  }
  const cs = read('lib/overlay/Overlay.cs')
  for (const k of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious', 'shy']) {
    assert.ok(cs.includes(`"emotion-${k}.png"`), `V2 loader missing emotion-${k}.png`)
  }
  assert.ok(read('scripts/build-v2-symbols.mjs').includes('情绪符号'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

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

test('V2 three special expressions are wired: pet uses shy, drag uses signature/curious, host sends special moods to V2 too', () => {
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('else if (t < 780) { moodOverride = "shy"; }'), 'V2 pet should reach shy')
  assert.ok(cs.includes('else if (IsV2Companion() && dragVelX > 140) moodOverride = "dragR";'), 'V2 drag should reach dragR')
  assert.ok(cs.includes('else if (IsV2Companion() && dragVelX < -140) moodOverride = "dragL";'), 'V2 drag should reach dragL')
  assert.ok(cs.includes('else moodOverride = "curious";'), 'V2 slow drag should reach curious')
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

test('V2 signature actions aligned with V3: each has 12 idle + 22 long + 2 drag frames and is wired', () => {
  for (const shape of ['cat', 'ghost', 'pig']) {
    for (let i = 1; i <= 12; i++) for (const ext of ['svg', 'png']) {
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-idle${i}.${ext}`, root)), `missing ${shape} idle${i}.${ext}`)
    }
    for (let i = 1; i <= 22; i++) for (const ext of ['svg', 'png']) {
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-long${i}.${ext}`, root)), `missing ${shape} long${i}.${ext}`)
    }
    for (const dir of ['L', 'R']) for (const ext of ['svg', 'png']) {
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-drag${dir}.${ext}`, root)), `missing ${shape} drag${dir}.${ext}`)
    }
  }
  const cs = read('lib/overlay/Overlay.cs')
  for (const name of ['CAT_IDLE_MS', 'GHOST_IDLE_MS', 'PIG_IDLE_MS']) assert.ok(cs.includes(name), `missing ${name}`)
  for (const shape of ['cat', 'ghost', 'pig']) assert.ok(cs.includes(`if (shapeKey == "${shape}") return TotalMs(`), `IdleTotalMs missing ${shape}`)
  assert.ok(cs.includes('cfgCompanionShape == "cat" ? CAT_IDLE_MS'), 'idle frames should include cat')
  assert.ok(cs.includes(': cfgCompanionShape == "ghost" ? GHOST_IDLE_MS'), 'idle frames should include ghost')
  assert.ok(cs.includes(': cfgCompanionShape == "pig" ? PIG_IDLE_MS'), 'idle frames should include pig')
  assert.ok(cs.includes('bool idleEligible = v2Now && !cfgReduceMotion'), 'idle signature should allow every modern shape')
  assert.equal(cs.includes('v2Now && IsV3ShapeKey(cfgCompanionShape) && !cfgReduceMotion'), false, 'V2 idle should not remain V3-only')
  assert.ok(cs.includes('StartReaction("long", now, 2200);'), 'long special should play for all modern shapes')
  assert.ok(cs.includes('if (t < 2200) moodOverride = "long" + (1 + (int)(t / 100));'))
  assert.ok(cs.includes('else if (IsV2Companion() && dragVelX > 140) moodOverride = "dragR";'))
  const durations = JSON.parse(read('scripts/v2-idle-durations.json'))
  assert.equal(durations.cat.length, 12)
  assert.equal(durations.ghost.length, 12)
  assert.equal(durations.pig.length, 12)
  assert.ok(durations.cat.reduce((a, b) => a + b, 0) > 1000 && durations.cat.reduce((a, b) => a + b, 0) < 1300)
  assert.ok(read('scripts/build-v2-signature.mjs').includes('V2「奶白软团三只」补齐'))
})

test('cat settings previews are regenerated from the new v9 neutral (not the stale old-cat thumbnail)', async () => {
  const sharp = createRequire(import.meta.url)('sharp')
  const src = read('client.src/10-previews.js')
  const marker = 'const COMPANION_PREVIEWS = '
  const start = src.indexOf(marker) + marker.length
  const end = src.indexOf('\n', start)
  assert.ok(start > 0 && end > start)
  const previews = JSON.parse(src.slice(start, end).trim().replace(/;$/, ''))
  const pal = { original: '#FFF9EF', lavender: '#DED6FF', sakura: '#FFD8E3', cloud: '#FFF9EF', mint: '#CDEFE2', cocoa: '#E7D2C2' }
  const svg = read('lib/overlay/assets/companion-cat-neutral.svg')
  assert.deepEqual(Object.keys(previews.cat).sort(), Object.keys(pal).sort(), 'cat should expose exactly the current six palette previews')
  for (const [key, color] of Object.entries(pal)) {
    const got = await sharp(Buffer.from(previews.cat[key].split(',')[1], 'base64')).ensureAlpha().raw().toBuffer()
    const want = await sharp(Buffer.from(svg.split('#FFF9EF').join(color)), { density: 144 }).resize(128, 128).ensureAlpha().raw().toBuffer()
    assert.ok(got.length === want.length && got.equals(want), `cat ${key} preview should match current v9 neutral (stale preview?)`)
  }
})

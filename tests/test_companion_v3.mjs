import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')

const V3 = ['sheep', 'hamster', 'sloth']
const MOODS = ['neutral', 'happy', 'thinking', 'surprised', 'grateful', 'sleepy', 'curious', 'shy']
const BLINKS = ['blink1', 'blink2', 'blink3', 'blinkhalf', 'blinkclosed']
const LONG = { sheep: 22, hamster: 22, sloth: 22 }
const IDLE = { sheep: 12, hamster: 15, sloth: 15 }

test('V3 shape contract: 3 × 8 moods + 5 blink frames, svg + png', () => {
  for (const shape of V3) {
    for (const m of [...MOODS, ...BLINKS]) {
      for (const ext of ['svg', 'png']) {
        const p = `lib/overlay/assets/companion-${shape}-${m}.${ext}`
        assert.ok(existsSync(new URL(p, root)), `missing ${p}`)
      }
    }
  }
})

test('V3 long-press special frames exist (swirl spin / cheek puff / big hug)', () => {
  for (const [shape, n] of Object.entries(LONG)) {
    for (let i = 1; i <= n; i++) for (const ext of ['svg', 'png']) {
      const p = `lib/overlay/assets/companion-${shape}-long${i}.${ext}`
      assert.ok(existsSync(new URL(p, root)), `missing ${p}`)
    }
  }
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('moodOverride = "long" + (1 + (int)(t / 100))'))
  assert.ok(cs.includes('StartReaction("long", now, 2200);'))
  assert.ok(cs.includes('SHEEP_IDLE_MS'))
  assert.ok(cs.includes('HAMSTER_IDLE_MS'))
  assert.ok(cs.includes('SLOTH_IDLE_MS'))
})

test('V3 idle signature frames + drag soft-lag frames exist', () => {
  for (const [shape, n] of Object.entries(IDLE)) {
    for (let i = 1; i <= n; i++) for (const ext of ['svg', 'png']) {
      const p = `lib/overlay/assets/companion-${shape}-idle${i}.${ext}`
      assert.ok(existsSync(new URL(p, root)), `missing ${p}`)
    }
  }
  for (const shape of V3) for (const dir of ['L', 'R']) for (const ext of ['svg', 'png']) {
    const p = `lib/overlay/assets/companion-${shape}-drag${dir}.${ext}`
    assert.ok(existsSync(new URL(p, root)), `missing ${p}`)
  }
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('reactKind == "idle"'))
  assert.ok(cs.includes('StartReaction("idle", now, idleMs)'))
  assert.ok(cs.includes('moodOverride = "dragR"'))
  assert.ok(cs.includes('moodOverride = "dragL"'))
  assert.ok(cs.includes('hoverR = 60.0 * Math.Max(0.01, cfgCompanionScale)'))
  assert.ok(cs.includes('!IsV3ShapeKey(shapeKey) && tv < 0.8f'))
})

test('V3 assets are wired into the modern-shape lists (host + overlay + client)', () => {
  const idx = read('index.js')
  assert.match(idx, /MODERN_COMPANION_SHAPES = new Set\(\['blob', 'star', 'cloud', 'cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum'\]\)/)
  assert.match(idx, /companionShape: z\.union\(\['blob', 'star', 'cloud', 'cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum'\]\)/)
  const cs = read('lib/overlay/Overlay.cs')
  assert.match(cs, /IsModernShapeKey[\s\S]*?shapeKey == "sheep"[\s\S]*?shapeKey == "hamster"[\s\S]*?shapeKey == "sloth"/)
  const cl = read('client.js')
  for (const id of V3) assert.ok(cl.includes(`id: '${id}'`) || cl.includes(`id:"${id}"`), `client shape ${id}`)
  assert.ok(cl.includes('v3 形象'))
  assert.ok(cl.includes('困困毛绒三只'))
  assert.ok(cl.includes('奶白软团三只'))
  assert.ok(cl.includes('sa-shape-pager'))
})

test('foundation: moodDirector is the single host outlet and has TTLs', () => {
  const idx = read('index.js')
  const curiousLead = read('lib/curious-lead.mjs')
  assert.match(idx, /function setCompanionMood\(mood, ttlMs = 0\)/)
  assert.equal((idx.match(/sendOverlay\('MOOD /g) || []).length, 1, 'only setCompanionMood should send raw MOOD')
  assert.ok(curiousLead.includes("setMood('thinking')"))
  assert.ok(idx.includes("setCompanionMood(thanks ? 'grateful' : 'happy', thanks ? 1600 : 3000)"))
  assert.ok(idx.includes("setCompanionMood('surprised', 1200)"))
  assert.ok(idx.includes("setCompanionMood(thanks ? 'grateful' : 'happy'"))
  assert.ok(idx.includes('pendingGratefulAt'))
  assert.ok(idx.includes("import { createCuriousLead } from './lib/curious-lead.mjs'"))
  assert.ok(idx.includes("setCompanionMood('sleepy')"))
})

test('foundation: old hover-scale and tempQuiet quiet path are gone, reaction slot exists', () => {
  const cs = read('lib/overlay/Overlay.cs')
  assert.equal(cs.includes('tempQuiet'), false)
  assert.equal(cs.includes('quietNotice'), false)
  assert.equal(cs.includes('hoverScale +='), false)
  assert.equal(cs.includes('hoverLift +='), false)
  assert.ok(cs.includes('ReactionPose(now'))
  assert.ok(cs.includes('StartPetReaction(now)'))
  assert.ok(cs.includes('StartReaction("drag"'))
  assert.ok(cs.includes('ReactionActive(now) && !drawerOpen'))
})

test('V3 previews: every V3 shape has 6 palette previews', () => {
  const cl = read('client.js')
  const marker = 'const COMPANION_PREVIEWS = '
  const i = cl.indexOf(marker)
  assert.ok(i > 0)
  let depth = 0, q = false, esc = false, end = -1
  for (let k = i + marker.length; k < cl.length; k++) {
    const c = cl[k]
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = false }
    else if (c === '"') q = true
    else if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) { end = k + 1; break } }
  }
  assert.ok(end > i)
  const obj = JSON.parse(cl.slice(i + marker.length, end))
  for (const shape of V3) {
    assert.ok(obj[shape], `previews ${shape}`)
    assert.deepEqual(Object.keys(obj[shape]).sort(), ['cloud', 'cocoa', 'lavender', 'mint', 'original', 'sakura'])
    for (const key of Object.keys(obj[shape])) assert.ok(obj[shape][key].startsWith('data:image/png;base64,'))
  }
})

test('V3-specific emotion symbols exist and are wired separately', () => {
  for (const k of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious']) {
    assert.ok(existsSync(new URL(`lib/overlay/assets/emotion-v3-${k}.png`, root)), `missing emotion-v3-${k}.png`)
    assert.ok(existsSync(new URL(`lib/overlay/assets/emotion-v3-${k}.svg`, root)), `missing emotion-v3-${k}.svg`)
  }
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('emotionSymbolsV3'))
  assert.ok(cs.includes('emotion-v3-thinking.png'))
  assert.ok(cs.includes('IsV3ShapeKey(cfgCompanionShape) ? emotionSymbolsV3 : (IsV4ShapeKey(cfgCompanionShape) ? emotionSymbolsV4 : emotionSymbols)'))
})

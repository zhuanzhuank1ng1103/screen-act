import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const MODERN = ['cat', 'ghost', 'pig', 'sheep', 'hamster', 'sloth', 'doll_red', 'doll_gray', 'doll_plum']
const BASE5 = ['neutral', 'happy', 'thinking', 'surprised', 'grateful']
const SPECIAL3 = ['sleepy', 'curious', 'shy']
const BLINKS = ['blink1', 'blink2', 'blink3', 'blinkhalf', 'blinkclosed']
const RASTER_ONLY = new Set(['doll_red', 'doll_gray', 'doll_plum'])

test('modern companion contract: every shape has 5 base + 3 special + 5 blink frames', () => {
  for (const shape of MODERN) {
    const exts = RASTER_ONLY.has(shape) ? ['png'] : ['svg', 'png']
    for (const mood of [...BASE5, ...SPECIAL3]) {
      for (const ext of exts) {
        assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${mood}.${ext}`, root)),
          `missing companion-${shape}-${mood}.${ext}`)
      }
    }
    for (const b of BLINKS) {
      for (const ext of exts) {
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
  assert.ok(idx.includes('curiousLead?.userMessage({ thanks })'))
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

test('V4 玩偶系列 · 垂耳兔: three dolls, 27 delivered frames each, six shared symbols', () => {
  const V4 = ['doll_red', 'doll_gray', 'doll_plum']
  const base = ['neutral', 'happy', 'thinking', 'surprised', 'grateful', 'sleepy', 'curious', 'shy']
  for (const shape of V4) {
    assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-neutral.png`, root)), `missing ${shape} neutral`)
    for (const m of base) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${m}.png`, root)), `missing ${shape} ${m}`)
    for (const b of BLINKS) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${b}.png`, root)), `missing ${shape} ${b}`)
    for (let i = 1; i <= 6; i++) {
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-idle${i}.png`, root)), `missing ${shape} idle${i}`)
      assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-long${i}.png`, root)), `missing ${shape} long${i}`)
    }
    for (const d of ['dragL', 'dragR']) assert.ok(existsSync(new URL(`lib/overlay/assets/companion-${shape}-${d}.png`, root)), `missing ${shape} ${d}`)
  }
  for (const k of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious']) {
    assert.ok(existsSync(new URL(`lib/overlay/assets/emotion-v4-${k}.png`, root)), `missing emotion-v4-${k}.png`)
  }
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('shapeKey == "doll_red" || shapeKey == "doll_gray" || shapeKey == "doll_plum"'))
  assert.ok(cs.includes('static readonly int[] DOLL_IDLE_MS = { 150, 170, 200, 220, 200, 160 };'))
  assert.ok(cs.includes('static readonly int[] DOLL_LONG_MS = { 250, 300, 400, 500, 450, 300 };'))
  assert.ok(cs.includes('IsV4ShapeKey(cfgCompanionShape) ? DOLL_IDLE_MS'))
  assert.ok(cs.includes('emotionSymbolsV4'))
  assert.ok(cs.includes('emotion-v4-'))
  assert.ok(cs.includes('colorKey == "original" || IsV4ShapeKey(shapeKey)'))
  const idx = read('index.js')
  assert.ok(idx.includes("'doll_red', 'doll_gray', 'doll_plum'"))
  const head = read('client.src/00-head.js')
  assert.ok(head.includes("id: 'doll_red', name: '垂耳兔'"))
  assert.ok(head.includes("id: 'doll_gray', name: '垂耳兔'"))
  assert.ok(head.includes("id: 'doll_plum', name: '垂耳兔'"))
  assert.ok(head.includes('三只戴着垂耳兔帽兜的小布偶，一只眼睛藏在刘海后面，抱着膝盖坐成一小团，安静地待在那里...'))
  const settings = read('client.src/40-settings.js')
  assert.ok(settings.includes("v4 形象 · 玩偶系列"))
  assert.ok(settings.includes("'光效颜色 · 主打色'"))
  assert.ok(settings.includes("'光效颜色：' + p.name"))
  assert.ok(settings.includes('光效板只调整身后的光晕颜色；三只垂耳兔的原画配色不变。'))
  assert.ok(settings.includes("if (DOLL_SHAPE_IDS.includes(s.id) && value.companionColor === 'custom') setField('companionColor', 'original')"))
  assert.ok(settings.includes('if (DOLL_SHAPE_IDS.includes(props.shapeId)) { setUrl(props.src); return undefined }'))
  const dollGate = settings.indexOf('...(isDollShape ? [')
  assert.ok(dollGate > settings.indexOf("'形象款式'"), 'V4 no-color gate must not hide the shape chooser')
  assert.ok(dollGate < settings.indexOf("'配色主题'"), 'V4 no-color gate must start at the palette section')
  // Windows Actions checkout can turn LF into CRLF; normalize before the line regex so
  // `.*` does not stop at the \r and make JSON.parse get a null match.
  const v4pre = read('client.src/11-v4-previews.js').replace(/\r\n/g, '\n')
  const m = v4pre.match(/const COMPANION_PREVIEWS_V4 = (.*)\n/)
  const previews = JSON.parse(m[1])
  for (const shape of V4) assert.deepEqual(Object.keys(previews[shape]), ['original'])
  const cl = read('client.js')
  assert.ok(cl.includes('玩偶系列') && cl.includes('垂耳兔') && cl.includes('doll_red'))
})

test('pig companion: every expression/blink/idle/long/drag/wing frame keeps a mouth', () => {
  const dir = new URL('../lib/overlay/assets/', import.meta.url)
  const svgs = readdirSync(dir).filter((name) => name.startsWith('companion-pig-') && name.endsWith('.svg')).sort()
  assert.equal(svgs.length, 69, 'expected full pig frame set')
  const mouth = /M43 69\.5Q50 76 57 69\.5|M44\.5 69Q50 73\.5 55\.5 69|M44\.5 70Q50 67\.5 55\.5 70|M46\.5 68Q48\.2 70 50 68Q51\.8 70 53\.5 68|<ellipse cx="50" cy="71\.5" rx="2\.7" ry="3\.8"/
  const missing = svgs.filter((name) => !mouth.test(readFileSync(new URL(name, dir), 'utf8')))
  assert.deepEqual(missing, [], 'every pig frame must have a mouth (including neutral/idle/blink/drag/curious/sleepy/shy)')
})

test('companion size range is 120–240% in settings, host clamp and overlay csize', () => {
  const settings = read('client.src/40-settings.js')
  assert.ok(settings.includes("范围 120–240（默认 120）"))
  assert.ok(settings.includes('min: 120, max: 240'))
  assert.ok(settings.includes('伙伴大小（120 到 240 百分比）'))
  assert.ok(settings.includes('n >= 120 && n <= 240'))
  assert.ok(settings.includes('Math.min(240, Math.max(120, Math.round(n)))'))
  assert.ok(settings.includes('% · 范围 120–240'))
  const idx = read('index.js')
  assert.ok(idx.includes('Math.max(1.2, Math.min(2.4, Math.round(v * 100) / 100))'))
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('cfgCompanionScale = Math.Max(1.2f, Math.Min(2.4f, cs));'))
  const cl = read('client.js')
  assert.ok(cl.includes('范围 120–240（默认 120）'))
})

test('thinking emotion symbol: all modern shapes persist after a 2s curious lead', () => {
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('if (k == "thinking") { emotionKey = k; emotionStart = DateTime.Now; emotionUntil = DateTime.MaxValue; return; }'))
  assert.ok(cs.includes('if (!IsModernShapeKey(cfgCompanionShape)) { emotionKey = ""; return; }'))
  const idx = read('index.js')
  assert.ok(idx.includes("import { createCuriousLead } from './lib/curious-lead.mjs'"))
  assert.ok(idx.includes('curiousLead = createCuriousLead({ setMood: (mood) => setCompanionMood(mood) })'))
  assert.ok(idx.includes('if (curiousLead) curiousLead.cancelPending()'), 'any other mood cancels the pending switch')
  assert.ok(idx.includes('curiousLead?.turnStart()'), 'turn/start uses the lead state machine')
  assert.ok(idx.includes('curiousLead?.ensureThinking()'), 'auto-status running uses the lead state machine')
  assert.ok(idx.includes('curiousLead?.turnEnd()'), 'turn/end cancels pending thinking and resets the per-turn slot')
  assert.ok(idx.includes('if (modern) curiousLead?.userMessage({ thanks })'))
  assert.equal(idx.includes('lastCompanionMoodSent'), false, 'the old guard that killed curious is gone')
  assert.equal(idx.includes("setCompanionMood('curious', 1200)"), false, 'curious is no longer a 1.2s TTL replacement for thinking')
})

test('new-install baseline is the V4 red-sweater 垂耳兔 at 120%', () => {
  const idx = read('index.js')
  assert.ok(idx.includes(".default('doll_red').volatile()"))
  assert.ok(idx.includes('companionScale: z.number().default(1.2).volatile()'))
  const head = read('client.src/00-head.js')
  assert.ok(head.includes("companionShape: 'doll_red',"))
  assert.ok(head.includes('companionScale: 1.2,'))
  const cs = read('lib/overlay/Overlay.cs')
  assert.ok(cs.includes('string cfgCompanionShape = "doll_red";'))
  assert.ok(cs.includes('float cfgCompanionScale = 1.2f;'))
})

test('plugin introduction avoids a fixed companion count and describes the own-loop positioning', () => {
  const pkg = JSON.parse(read('package.json'))
  const zh = JSON.parse(read('locale/zh.json'))
  const en = JSON.parse(read('locale/en.json'))
  for (const text of [pkg.description, zh.meta.description, en.meta.description]) {
    assert.equal(/九位|十二位|\bnine\b/i.test(text), false, 'intro must not hard-code a companion count')
  }
  // 2026-12-22 own-loop positioning: the intro now leads with screen_action / screen-act unified.
  assert.ok(zh.meta.description.includes('screen_action'))
  assert.ok(zh.meta.description.includes('screen-act unified'))
  assert.ok(zh.meta.description.includes('UIA'))
  assert.ok(zh.meta.description.includes('小伙伴'))
  assert.ok(/screen_action/.test(en.meta.description))
  assert.ok(/screen-act unified/.test(en.meta.description))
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

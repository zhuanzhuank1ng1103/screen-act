import test from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { unlink } from 'node:fs/promises'
import sharp from 'sharp'
import { lookDelta, lookTargets, buildIncrementalRegions, resetState, ocrModelBytes } from '../lib/ocr.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const FIX = join(here, 'fixtures', 'ocr-900.png')
// 自包含的合成夹具：由公开的 ocr-900.png 放大到 2560×1528，不含真实对话内容。
const BIG = join(here, 'fixtures', 'ocr-2560.png')

function fakeDiff(over = {}) {
  return { sameSize: true, width: 900, height: 220, kind: 'minor', areaRatio: 0.012, diffPixels: 10, regions: [{ x: 500, y: 150, w: 60, h: 20 }], ...over }
}
const fakeLines = [
  { text: 'SCREEN', x: 100, y: 80, confidence: 1, box: { left: 20, top: 30, width: 300, height: 90 } },
  { text: '123', x: 700, y: 80, confidence: 1, box: { left: 640, top: 40, width: 140, height: 80 } },
]

test('buildIncrementalRegions: 小变化只覆盖变化区；换场景/大变化/太多区域返回 null', () => {
  const regs = buildIncrementalRegions(fakeDiff(), fakeLines, 900, 220)
  assert.ok(Array.isArray(regs) && regs.length === 1, '应该有一个变化区')
  assert.ok(regs[0].w >= 24 && regs[0].h >= 24)
  assert.ok(regs[0].x <= 500 && regs[0].y <= 150)
  assert.equal(buildIncrementalRegions(fakeDiff({ kind: 'scene-cut' }), fakeLines, 900, 220), null)
  assert.equal(buildIncrementalRegions(fakeDiff({ areaRatio: 0.31 }), fakeLines, 900, 220), null)
  assert.equal(buildIncrementalRegions(fakeDiff({ regions: [] }), fakeLines, 900, 220), null)
  assert.equal(buildIncrementalRegions({ ...fakeDiff(), sameSize: false }, fakeLines, 900, 220), null)
  const many = Array.from({ length: 30 }, (_, i) => ({ x: 10 + i * 20, y: 10, w: 5, h: 5 }))
  assert.equal(buildIncrementalRegions(fakeDiff({ regions: many }), fakeLines, 900, 220), null)
})

test('lookDelta: 小变化走变化区 OCR，结果里带 incremental；SCREEN_ACT_OCR_INCREMENTAL=0 回退全屏', async (t) => {
  if (await ocrModelBytes() < 30000000) {
    if (process.env.SCREEN_ACT_REQUIRE_OCR_MODEL === '1') assert.fail('OCR 模型未下载：CI 需先 node scripts/warm-ocr.mjs')
    t.skip('OCR 模型未下载（先一键部署）'); return
  }
  const mod = join(tmpdir(), `screen-act-inc-test-${process.pid}.png`)
  const cfg = await sharp(BIG).metadata()
  // 2560×1528 的合成整屏：小块变化面积 < 0.02 阈值 → 走增量。
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cfg.width}" height="${cfg.height}"><rect x="30" y="${cfg.height - 90}" width="360" height="54" fill="#ffffff"/><text x="42" y="${cfg.height - 50}" font-family="Arial" font-size="34" font-weight="700" fill="#000000">DELTA 789</text></svg>`
  await sharp(BIG).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(mod)
  try {
    resetState()
    const first = await lookDelta(BIG, { stateKey: 'inc-test' })
    assert.equal(first.mode, 'full')
    const inc = await lookDelta(mod, { stateKey: 'inc-test' })
    assert.equal(inc.mode, 'delta')
    assert.ok(inc.incremental && inc.incremental.regions >= 1, '应该走增量区域 OCR，而不是整屏')
    assert.match(inc.text, /DELTA|789/)
    // 旧行必须还在：增量结果不能把没变的文字丢掉
    resetState()
    const full = await lookDelta(mod, { stateKey: 'inc-test-full' })
    assert.equal(full.mode, 'full')
    assert.ok(full.text.includes('DELTA'), '全屏结果应包含 DELTA')

    // 环境变量关掉 → 必须回退旧的全屏路径（没有 incremental）
    resetState()
    await lookDelta(BIG, { stateKey: 'inc-test-off' })
    const old = process.env.SCREEN_ACT_OCR_INCREMENTAL
    process.env.SCREEN_ACT_OCR_INCREMENTAL = '0'
    try {
      const off = await lookDelta(mod, { stateKey: 'inc-test-off' })
      assert.equal(off.mode, 'delta')
      assert.equal(off.incremental, null, '关掉增量时不应带 incremental')
    } finally {
      if (old === undefined) delete process.env.SCREEN_ACT_OCR_INCREMENTAL
      else process.env.SCREEN_ACT_OCR_INCREMENTAL = old
    }
  } finally {
    await unlink(mod).catch(() => {})
  }
})

test('T02 lookTargets: 带 stateKey 时小变化走增量（incremental），结果仍命中 targets', async (t) => {
  if (await ocrModelBytes() < 30000000) {
    if (process.env.SCREEN_ACT_REQUIRE_OCR_MODEL === '1') assert.fail('OCR 模型未下载：CI 需先 node scripts/warm-ocr.mjs')
    t.skip('OCR 模型未下载（先一键部署）'); return
  }
  const mod = join(tmpdir(), `screen-act-targets-inc-test-${process.pid}.png`)
  const cfg = await sharp(BIG).metadata()
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cfg.width}" height="${cfg.height}"><rect x="30" y="${cfg.height - 90}" width="360" height="54" fill="#ffffff"/><text x="42" y="${cfg.height - 50}" font-family="Arial" font-size="34" font-weight="700" fill="#000000">TARGET 789</text></svg>`
  await sharp(BIG).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(mod)
  try {
    resetState()
    const first = await lookTargets(BIG, { stateKey: 'targets-inc', targets: ['SCREEN'] })
    assert.ok(first.count >= 1, '全屏时应命中 SCREEN')
    assert.equal(first.incremental, null, '首次是全屏 OCR，没有 incremental')
    const inc = await lookTargets(mod, { stateKey: 'targets-inc', targets: ['SCREEN'] })
    assert.ok(inc.incremental && inc.incremental.regions >= 1, '带 stateKey 的小变化应走增量区域 OCR')
    assert.ok(inc.count >= 1, '增量结果仍应命中 SCREEN（旧行没丢）')
    assert.equal(inc.mode, 'targets')
    // 不带 stateKey → 仍走原来的全屏路径（没有 incremental）
    const noKey = await lookTargets(mod, { targets: ['SCREEN'] })
    assert.equal(noKey.incremental, null)
  } finally {
    await unlink(mod).catch(() => {})
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { look, ocrModelBytes } from '../lib/ocr.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const CASES = [
  { file: 'ocr-900.png', w: 900, h: 220, screenX: 272, screenY: 108, numX: 737, numY: 108 },
  { file: 'ocr-1350.png', w: 1350, h: 330, screenX: 410, screenY: 162, numX: 1105, numY: 162 },
]

for (const c of CASES) {
  test('OCR snapshot ' + c.file + ' (key lines ±3px)', async (t) => {
    if (await ocrModelBytes() < 30000000) {
      if (process.env.SCREEN_ACT_REQUIRE_OCR_MODEL === '1') assert.fail('OCR 模型未下载：CI 需先 node scripts/warm-ocr.mjs')
      t.skip('OCR 模型未下载（先一键部署）'); return
    }
    const _t0 = Date.now()
    const r = await look(join(here, 'fixtures', c.file), {})
    const _ms = Date.now() - _t0
    const _max = Number(process.env.SCREEN_ACT_OCR_MAX_MS || 15000)
    assert.ok(_ms < _max, 'OCR 耗时 ' + _ms + 'ms 超过门槛 ' + _max + 'ms（可用 SCREEN_ACT_OCR_MAX_MS 放宽/收紧）')
    const lines = r.lines || []
    const text = lines.map((l) => l.text).join(' ')
    assert.ok(/SCREEN/.test(text), '应识别出 SCREEN: ' + text)
    assert.ok(/123/.test(text), '应识别出 123: ' + text)
    const sc = lines.find((l) => l.text === 'SCREEN')
    assert.ok(sc, '缺 SCREEN 行')
    assert.ok(Math.abs(sc.x - c.screenX) <= 3, 'SCREEN.x ' + sc.x + ' 应≈' + c.screenX)
    assert.ok(Math.abs(sc.y - c.screenY) <= 3, 'SCREEN.y ' + sc.y + ' 应≈' + c.screenY)
    const num = lines.find((l) => l.text === '123')
    assert.ok(num, '缺 123 行')
    assert.ok(Math.abs(num.x - c.numX) <= 3, '123.x ' + num.x + ' 应≈' + c.numX)
    assert.ok(Math.abs(num.y - c.numY) <= 3, '123.y ' + num.y + ' 应≈' + c.numY)
  })
}

test('OCR coordinates scale proportionally (900 → 1350 = ×1.5)', async (t) => {
  if (await ocrModelBytes() < 30000000) {
      if (process.env.SCREEN_ACT_REQUIRE_OCR_MODEL === '1') assert.fail('OCR 模型未下载：CI 需先 node scripts/warm-ocr.mjs')
      t.skip('OCR 模型未下载（先一键部署）'); return
    }
  const a = await look(join(here, 'fixtures', 'ocr-900.png'), {})
  const b = await look(join(here, 'fixtures', 'ocr-1350.png'), {})
  const sa = (a.lines || []).find((l) => l.text === 'SCREEN')
  const sb = (b.lines || []).find((l) => l.text === 'SCREEN')
  assert.ok(sa && sb)
  assert.ok(Math.abs(sb.x - sa.x * 1.5) <= 6, 'x 应随图片尺寸等比缩放')
  assert.ok(Math.abs(sb.y - sa.y * 1.5) <= 6, 'y 应随图片尺寸等比缩放')
})

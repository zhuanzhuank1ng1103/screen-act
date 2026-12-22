import test from 'node:test'
import assert from 'node:assert/strict'
import { renderScreenBlocks } from '../unified/index.js'
import { screenActionOutcome, phaseBubbleText } from '../lib/task-phase.mjs'
import { evidenceFrameSvg } from '../unified/failure-evidence.mjs'
import sharp from 'sharp'
import { annotateFailureScreenshot } from '../unified/failure-evidence.mjs'

test('ambiguous UIA match: no action executed, model gets candidates + index hint', () => {
  const result = { ok: false, act: 'invoke', error: 'ambiguous', engine: 'uia', window: 'T03', targetCount: 2, candidates: [
    { type: 'Button', name: '保存', x: 10, y: 20, w: 80, h: 30 },
    { type: 'Button', name: '保存', x: 110, y: 20, w: 80, h: 30 },
  ] }
  const text = renderScreenBlocks(result)[0].text
  assert.ok(text.includes('2 个匹配控件'))
  assert.ok(text.includes('本次没有执行任何动作'))
  assert.ok(text.includes('[0] [Button] "保存"'))
  assert.ok(text.includes('index'))
  const outcome = screenActionOutcome({ kind: 'accept', content: [{ type: 'text', text }] }, {})
  assert.equal(outcome.ok, false)
  assert.equal(outcome.error, 'ambiguous')
  assert.equal(outcome.targetCount, 2)
  assert.ok(phaseBubbleText('waiting', {}, outcome).includes('2 个匹配控件'))
})

test('failure evidence frame draws a red annotation at the screenshot bounds', () => {
  const svg = evidenceFrameSvg(800, 600)
  assert.ok(svg.includes('stroke="#ff4d5e"'))
  assert.ok(svg.includes('width="800"') && svg.includes('height="600"'))
  assert.ok(svg.includes('fill="none"'))
})

test('annotateFailureScreenshot reads the existing evidence attachment, draws the red frame and returns a new image block', async () => {
  const src = await sharp({ create: { width: 120, height: 80, channels: 4, background: { r: 20, g: 20, b: 20, alpha: 1 } } }).png().toBuffer()
  let saved = null
  const ctx = {
    attachments: {
      async readImage(ref) { assert.equal(ref.attachmentId, 'sha256:orig'); return { ref, data: new Uint8Array(src) } },
      async saveImage({ data, mediaType }) {
        saved = data
        const m = await sharp(data).metadata()
        return { attachmentId: 'sha256:annotated', mediaType, width: m.width, height: m.height, bytes: data.length }
      },
    },
  }
  const block = await annotateFailureScreenshot(ctx, [{ type: 'image', attachment: { attachmentId: 'sha256:orig', mediaType: 'image/png' } }])
  assert.ok(block && block.type === 'image')
  assert.equal(block.attachment.attachmentId, 'sha256:annotated')
  assert.equal(block.attachment.width, 120)
  const raw = await sharp(saved).raw().toBuffer()
  let red = 0
  for (let i = 0; i + 2 < raw.length; i += 3) { if (raw[i] > 200 && raw[i + 1] < 120 && raw[i + 2] < 120) red++ }
  assert.ok(red > 0, 'red frame pixels exist in the annotated png')
})

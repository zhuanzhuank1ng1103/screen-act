import test from 'node:test'
import assert from 'node:assert/strict'
import { __overlayTest } from '../index.js'

const { VOICE_KWS_ASSET, voiceKwsArchiveProblem } = __overlayTest

test('voice-kws manifest: 独立 Release URL / bytes / sha256 格式', () => {
  assert.equal(VOICE_KWS_ASSET.bytes, 22680321)
  assert.match(VOICE_KWS_ASSET.sha256, /^[0-9a-f]{64}$/)
  assert.match(VOICE_KWS_ASSET.url, /releases\/download\/voice-kws-v1\/voice-kws-v1\.zip$/)
  assert.ok(!VOICE_KWS_ASSET.url.includes('/v0.59.0/'), '不能绑在旧的插件 Release 上')
})

test('voice-kws 校验函数: 非 zip / 大小对但内容错 都被拒', () => {
  assert.notEqual(voiceKwsArchiveProblem(Buffer.from('not a zip')), '')
  assert.notEqual(voiceKwsArchiveProblem(Buffer.alloc(VOICE_KWS_ASSET.bytes)), '')
})

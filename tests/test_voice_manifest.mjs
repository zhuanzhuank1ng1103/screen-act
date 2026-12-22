import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('点「停止听写」是结束录音进入识别，不是取消', () => {
  const vad = readFileSync(new URL('../voice-kws/vad-record.mjs', import.meta.url), 'utf8')
  assert.ok(vad.includes('stopSignal = null'), 'recordWithSilero accepts a stopSignal')
  assert.ok(vad.includes('stoppedByUser: true'), 'manual stop resolves with collected audio')
  assert.ok(vad.includes('samples: captured'), 'manual stop hands collected samples to ASR')
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('stopSignal: captureStopCtl.signal'), 'startVoiceListen wires the stop controller')
  assert.ok(idx.includes('voiceToggleIntent(lastVoiceUiState)'), 'VOICE_TOGGLE uses shared state rules')
})

test('正在听写时不会开始朗读（上一轮回答不抢麦克风）', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes("if (!canSpeakNow(lastVoiceUiState, voiceCaptureBusy)) return { ok: false, error: '正在听写，先不朗读' }"), 'speakVoiceNow refuses to talk over recording')
  assert.ok(idx.includes('canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)'), 'turn/end skips auto-speak while recording')
})

test('蓝色话筒只做开始 / 停止并识别；红色方块是单独的取消（VOICE_CANCEL）', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const drawer = readFileSync(new URL('../lib/overlay/assets/drawer.js', import.meta.url), 'utf8')
  const overlay = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.ok(idx.includes("line === 'VOICE_CANCEL'"), 'host handles explicit cancel message')
  assert.ok(drawer.includes("postMessage('voicecancel')"), 'red button sends cancel, not toggle')
  assert.ok(!drawer.includes("voiceStop.addEventListener('click', () => window.chrome.webview.postMessage('voice'))"), 'red button no longer shares the blue toggle')
  assert.ok(overlay.includes('VOICE_CANCEL'), 'Overlay forwards the cancel message')
  assert.ok(drawer.includes("'voice'") && drawer.includes("micBtn.addEventListener('click'"), 'blue stays on toggle')
})

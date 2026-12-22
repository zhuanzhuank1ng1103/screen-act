import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { VOICE_STATE, voiceToggleIntent, canStartCapture, canSpeakNow, canAutoSpeakAfterTurn, wakeThresholdOf } from '../lib/voice-state.mjs'
import { __overlayTest } from '../index.js'

test('voice toggle: listening / confirming = finish (submit), thinking = cancel, speaking / idle = start', () => {
  assert.equal(voiceToggleIntent(VOICE_STATE.LISTENING), 'finish')
  assert.equal(voiceToggleIntent(VOICE_STATE.CONFIRMING), 'finish')
  assert.equal(voiceToggleIntent(VOICE_STATE.THINKING), 'busy')
  assert.equal(voiceToggleIntent(VOICE_STATE.SPEAKING), 'start')
  assert.equal(voiceToggleIntent(VOICE_STATE.IDLE), 'start')
})

test('cannot start a second capture while listening / confirming / thinking', () => {
  for (const s of [VOICE_STATE.LISTENING, VOICE_STATE.CONFIRMING, VOICE_STATE.THINKING]) assert.equal(canStartCapture(s), false)
  assert.equal(canStartCapture(VOICE_STATE.IDLE), true)
  assert.equal(canStartCapture(VOICE_STATE.SPEAKING), true)
})

test('TTS never starts while capture is busy (including listening / confirming / thinking)', () => {
  for (const s of [VOICE_STATE.IDLE, VOICE_STATE.SPEAKING, VOICE_STATE.THINKING]) assert.equal(canSpeakNow(s, true), false)
  for (const s of [VOICE_STATE.LISTENING, VOICE_STATE.CONFIRMING, VOICE_STATE.THINKING]) assert.equal(canSpeakNow(s, false), false)
  assert.equal(canSpeakNow(VOICE_STATE.IDLE, false), true)
  assert.equal(canSpeakNow(VOICE_STATE.SPEAKING, false), true)
})

test('turn/end auto speak is skipped while capture active; allowed after it', () => {
  assert.equal(canAutoSpeakAfterTurn(VOICE_STATE.LISTENING, true), false)
  assert.equal(canAutoSpeakAfterTurn(VOICE_STATE.CONFIRMING, true), false)
  assert.equal(canAutoSpeakAfterTurn(VOICE_STATE.THINKING, true), false)
  assert.equal(canAutoSpeakAfterTurn(VOICE_STATE.IDLE, false), true)
})

test('index.js wires the shared voice-state rules into toggle / speak / turn-end', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes("from './lib/voice-state.mjs'"))
  assert.ok(idx.includes('voiceToggleIntent(lastVoiceUiState)'), 'toggle intent is used')
  assert.ok(idx.includes("line === 'VOICE_CANCEL'"), 'red cancel path exists')
  assert.ok(idx.includes('!canSpeakNow(lastVoiceUiState, voiceCaptureBusy)'))
  assert.ok(idx.includes('canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)'))
})

test('voice continuous defaults off, endpoint default stays 1.5s; config wired', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('voiceEndSilenceMs: z.union([1000, 1500, 2500]).default(1500)'))
  assert.ok(idx.includes('voiceContinuous: z.boolean().default(false)'))
  assert.ok(idx.includes('minSilenceMs: readUiConfig().voiceEndSilenceMs, confirmMs: 800'))
  const settings = readFileSync(new URL('../client.src/40-settings.js', import.meta.url), 'utf8')
  assert.ok(settings.includes("label: '说完后等多久自动停'"))
  assert.ok(settings.includes("label: '连续对话'"))
})

test('transcription follows DSH selected speech recognizer (never silently picks cloud deepseek-asr)', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('snap.selection?.providerId'), 'reads DSH speechToText selection')
  assert.ok(!idx.includes("forced || ready.find((p) => p.id === 'deepseek-asr')"), 'no hard-coded cloud preference')
  assert.ok(idx.includes('你选择的语音识别器未就绪：'), 'when selected provider is not ready, tell the user instead of switching provider')
})

test('settings explains cloud vs local choice and shows the current DSH recognizer; 402 maps to a clear message', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../client.src/40-settings.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('voice.selection') || idx.includes('selection: (() =>'), 'voiceKwsState exposes selection')
  assert.ok(settings.includes('当前 DSH 语音识别器：'), 'settings shows current provider')
  assert.ok(settings.includes('云端识别（登录账号；余额/额度由账号决定）') || settings.includes('DeepSeek 云端识别（登录账号；余额/额度由账号决定）'))
  assert.ok(settings.includes('Insufficient Balance') && settings.includes('换成本地 SenseVoice'), 'settings explains 402')
  assert.ok(idx.includes("return '云端识别余额不足'"), 'bubble maps 402 to a specific category')
})

test('OCR engine is preloaded before voice-kws loads sherpa-onnx (Windows onnxruntime.dll order fix)', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const a = idx.indexOf('await preloadOcrEngine()')
  const b = idx.indexOf("import(pathToFileURL(join(dir, 'engine.mjs')).href)")
  assert.ok(a > 0 && b > a, 'preload happens before loading voice-kws engine')
  assert.ok(idx.includes('prewarmOcr'), 'enabled voice schedules a quiet OCR prewarm at startup')
  const ocr = readFileSync(new URL('../lib/ocr.mjs', import.meta.url), 'utf8')
  assert.ok(ocr.includes('export async function preloadOcrEngine()'))
})

test('continuous followup still starts when TTS is unavailable or fails (speakVoiceNow.ok=false fallback)', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('if (!r?.ok && canAutoSpeakAfterTurn(lastVoiceUiState, voiceCaptureBusy)) scheduleVoiceFollowup()'), 'failed/missing TTS falls back to follow-up listen')
  assert.ok(idx.includes('voiceAutoSpeak && reply && canFollow'), 'turn/end still tries TTS when available')
})

test('wake sensitivity thresholds: lower = more sensitive, default high(0.15), wired to KWS and settings', () => {
  assert.equal(wakeThresholdOf('strict'), 0.35)
  assert.equal(wakeThresholdOf('standard'), 0.25)
  assert.equal(wakeThresholdOf('high'), 0.15)
  assert.equal(wakeThresholdOf('max'), 0.08)
  assert.equal(wakeThresholdOf('bogus'), 0.15)
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const engine = readFileSync(new URL('../voice-kws/engine.mjs', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../client.src/40-settings.js', import.meta.url), 'utf8')
  assert.ok(idx.includes("voiceWakeSensitivity: z.union(['strict', 'standard', 'high', 'max']).default('high')"))
  assert.ok(idx.includes('keywordsThreshold: wakeThresholdOf(cfg.voiceWakeSensitivity)'))
  assert.ok(engine.includes('keywordsThreshold = 0.25') && engine.includes('keywordsThreshold: Number.isFinite'))
  assert.ok(settings.includes("label: '唤醒灵敏度'") && settings.includes('更灵敏 · 0.15（默认）'))
})

test('wake word validation accepts a normal phrase and rejects too-short/common/unpronounceable input', async () => {
  const ok = await __overlayTest.checkVoiceKeyword('小助手')
  assert.equal(ok.ok, true)
  assert.equal((await __overlayTest.checkVoiceKeyword('')).ok, false)
  assert.equal((await __overlayTest.checkVoiceKeyword('你好')).ok, false)
  assert.equal((await __overlayTest.checkVoiceKeyword('@@@')).ok, false)
  const s = readFileSync(new URL('../client.src/40-settings.js', import.meta.url), 'utf8')
  assert.ok(s.includes('/screen-act/voice-wake-check?text='), 'settings checks before saving the wake word')
})

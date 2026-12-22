// Voice microphone ownership — pure rules shared by index.js and tests.
// The actual capture / ASR / TTS still lives in index.js and voice-kws; this module only
// decides "what should a click do" and "may TTS start now" so the branches cannot drift.
export const VOICE_STATE = Object.freeze({
  IDLE: 'idle',
  LISTENING: 'listening',
  CONFIRMING: 'confirming',
  THINKING: 'thinking', // 录音已结束，正在识别（UI: 正在识别…）
  SPEAKING: 'speaking',
})

export function voiceToggleIntent(state) {
  if (state === 'listening' || state === 'confirming') return 'finish'
  if (state === 'thinking') return 'busy' // 蓝色话筒不再取消；取消只走红色按钮
  return 'start'
}

// A capture must not start while another capture / ASR is using the microphone.
// Speaking is different: starting a new capture interrupts speaking on purpose.
export function canStartCapture(state) {
  return state !== 'listening' && state !== 'confirming' && state !== 'thinking'
}

// TTS must never speak over an active capture / ASR. Starting capture stops TTS first.
export function canSpeakNow(state, captureBusy = false) {
  return !captureBusy && state !== 'listening' && state !== 'confirming' && state !== 'thinking'
}

export function canAutoSpeakAfterTurn(state, captureBusy = false) {
  return canSpeakNow(state, captureBusy)
}

// KWS `keywordsThreshold`: 越低越灵敏（也越容易被旁人说到同词时误唤醒）。
export const VOICE_WAKE_THRESHOLDS = Object.freeze({ strict: 0.35, standard: 0.25, high: 0.15, max: 0.08 })
export function wakeThresholdOf(level) {
  return VOICE_WAKE_THRESHOLDS[level] ?? VOICE_WAKE_THRESHOLDS.high
}

// Silero VAD recording, matching dsh-orb-cordis: sherpa-onnx Vad on the same
// 16 kHz float32 capture stream that feeds the wake-word spotter.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const CAPTURE_DIR = join(here, 'capture')
const CAPTURE_EXE = join(CAPTURE_DIR, 'dsh-orb-voice-capture.exe')
const VAD_MODEL = join(here, 'model', 'silero_vad.onnx')
const RATE = 16000
const FRAME = 512
const require = createRequire(import.meta.url)

const sharedVads = new Map()
let sharedVadError = ''

function getVad(minSilenceMs = 1500) {
  const ms = Math.max(500, Math.min(5000, Math.round(Number(minSilenceMs) || 1500)))
  if (sharedVads.has(ms)) return sharedVads.get(ms)
  if (sharedVadError) throw new Error(sharedVadError)
  try {
    const sherpa = require('sherpa-onnx-node')
    if (!existsSync(VAD_MODEL)) throw new Error('silero_vad.onnx missing')
    const vad = new sherpa.Vad({
      sileroVad: {
        model: VAD_MODEL, threshold: 0.5, minSilenceDuration: ms / 1000,
        minSpeechDuration: 0.25, maxSpeechDuration: 30, windowSize: FRAME,
      },
      sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0,
    }, 31.5)
    sharedVads.set(ms, vad)
    return vad
  } catch (error) {
    sharedVadError = String(error?.message ?? error)
    throw error
  }
}

const concat = (a, b) => {
  if (!a || a.length === 0) return b || new Float32Array(0)
  if (!b || b.length === 0) return a
  const out = new Float32Array(a.length + b.length)
  out.set(a, 0); out.set(b, a.length)
  return out
}

const rmsOf = (samples) => {
  let sum = 0
  for (let i = 0; i < samples.length; i++) { const v = samples[i] || 0; sum += v * v }
  return samples.length ? Math.sqrt(sum / samples.length) : 0
}

// Same mapping as dsh-orb level.ts: quiet speech should visibly move the meter.
const normalizeLevel = (rms) => rms <= 0.0005 ? 0 : Math.min(1, Math.sqrt(Math.min(rms, 0.35) / 0.35))

export function recordWithSilero({ maxSeconds = 20, noSpeechMs = 5000, onLevel, onStatus, onChild, stopSignal = null, minSilenceMs = 1500, confirmMs = 0 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now()
    let settled = false
    let child = null
    let vad = null
    let timer = null
    let speechStarted = false
    let firstSpeechAt = 0
    let pending = Buffer.alloc(0)
    let tail = new Float32Array(0)
    let captured = new Float32Array(0)
    let stopHandler = null
    let confirmTimer = null
    let confirming = false
    let lastLevelAt = 0, levelValue = 0

    const finishCaptured = (extra = {}) => {
      if (settled) return
      if (captured.length === 0) { finish({ ok: false, error: 'no-speech' }); return }
      finish({
        ok: true, samples: captured, sampleRate: RATE,
        speechStartedMs: firstSpeechAt ? firstSpeechAt - started : 0,
        ...extra,
      })
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearInterval(timer)
      if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null }
      if (stopHandler && stopSignal) { try { stopSignal.removeEventListener('abort', stopHandler) } catch { } }
      if (child) { try { child.kill() } catch { } }
      try { if (vad) vad.clear() } catch { }
      try { onLevel?.(0) } catch { }
      resolve(Object.assign({ elapsedMs: Date.now() - started }, result))
    }

    try {
      if (!existsSync(CAPTURE_EXE)) throw new Error('capture helper missing')
      vad = getVad(minSilenceMs)
      vad.clear()
      child = spawn(CAPTURE_EXE, [], { cwd: CAPTURE_DIR, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
      try { onChild?.(child) } catch { }
    } catch (error) {
      finish({ ok: false, error: String(error?.message ?? error) })
      return
    }

    const consume = (samples) => {
      if (settled) return
      const now0 = Date.now()
      // 手动「停止听写」时要把已经说过的部分送去识别：留一份从开始到现在的完整音频。
      captured = concat(captured, samples)
      if (now0 - lastLevelAt >= 40) {
        for (let off = 0; off < samples.length; off += 800) {
          const n = Math.min(800, samples.length - off)
          let ss = 0
          for (let i = 0; i < n; i++) { const v = samples[off + i] || 0; ss += v * v }
          const target = normalizeLevel(Math.sqrt(ss / n))
          levelValue = target >= levelValue ? target : levelValue * 0.78 + target * 0.22
        }
        lastLevelAt = now0
        try { onLevel?.(Math.round(levelValue * 1000) / 1000) } catch { }
      }

      const all = concat(tail, samples)
      let i = 0
      for (; i + FRAME <= all.length; i += FRAME) {
        vad.acceptWaveform(all.subarray(i, i + FRAME))
        if (!speechStarted && vad.isDetected()) { speechStarted = true; firstSpeechAt = Date.now() }
        if (confirming) {
          // 确认窗里又听到声音：刚才那句话还没完，回到 listening 继续收同一句。
          if (vad.isDetected()) {
            confirming = false
            if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null }
            try { onStatus?.({ confirming: false }) } catch { }
          }
          continue
        }
        if (!vad.isEmpty()) {
          if (confirmMs > 0) {
            // 先别急着发：进入 800ms 确认窗，继续听你有没有接着说。
            confirming = true
            try { vad.clear() } catch { }
            try { onStatus?.({ confirming: true }) } catch { }
            confirmTimer = setTimeout(() => {
              confirmTimer = null
              if (!settled) finishCaptured({ stoppedByUser: false })
            }, confirmMs)
            continue
          }
          finishCaptured({ stoppedByUser: false })
          return
        }
      }
      tail = all.slice(i)
    }

    let eline = ''
    child.stderr.on('data', (chunk) => {
      if (settled) return
      eline += chunk.toString('utf8')
      let nl
      while ((nl = eline.indexOf('\n')) >= 0) {
        const line = eline.slice(0, nl).trim(); eline = eline.slice(nl + 1)
        try {
          const msg = JSON.parse(line)
          if (msg.event === 'ready') { try { onStatus?.({ ready: true, aec: msg.aec === true }) } catch { } }
          else if (msg.event === 'error') finish({ ok: false, error: String(msg.message || msg.code || 'capture error') })
        } catch { }
      }
    })

    child.stdout.on('data', (chunk) => {
      if (settled) return
      pending = Buffer.concat([pending, chunk])
      const usable = pending.length - (pending.length % 4)
      if (usable < 4) return
      const slice = Buffer.from(pending.subarray(0, usable))
      pending = Buffer.from(pending.subarray(usable))
      const samples = new Float32Array(slice.buffer, slice.byteOffset, usable / 4)
      try { consume(new Float32Array(samples)) } catch (error) { finish({ ok: false, error: String(error?.message ?? error) }) }
    })
    child.on('error', (error) => { if (!settled) finish({ ok: false, error: String(error?.message ?? error) }) })
    child.on('exit', () => { if (!settled) finish({ ok: false, error: 'capture exited' }) })
    timer = setInterval(() => {
      if (settled) return
      const elapsed = Date.now() - started
      if (!speechStarted && elapsed >= noSpeechMs) finish({ ok: false, error: 'no-speech' })
      else if (elapsed >= maxSeconds * 1000) finish({ ok: false, error: 'speech too long' })
    }, 100)

    // 点「停止听写」≠ 取消：正常结束录音，把已收到的声音交给后面的识别 / 发送。
    if (stopSignal) {
      stopHandler = () => {
        if (settled) return
        if (captured.length === 0) { finish({ ok: false, error: 'no-speech' }); return }
        finish({
          ok: true, samples: captured, sampleRate: RATE,
          speechStartedMs: firstSpeechAt ? firstSpeechAt - started : 0,
          stoppedByUser: true,
        })
      }
      try {
        if (stopSignal.aborted) stopHandler()
        else stopSignal.addEventListener('abort', stopHandler, { once: true })
      } catch { }
    }
  })
}

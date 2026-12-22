// Local acoustic wake-word engine: 16 kHz mono float32 from the native capture
// helper (with AEC when available) → sherpa-onnx KeywordSpotter.
// The native capture helper and the keyword tokenizer come from dsh-orb-cordis
// (MIT); the model is sherpa-onnx-kws-zipformer-zh-en-3M (Apache-2.0).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { contextFromFiles, tokenizeKeyword } from './keywords.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const MODEL_DIR = join(here, 'model')
const CAPTURE_DIR = join(here, 'capture')
const CAPTURE_EXE = join(CAPTURE_DIR, 'dsh-orb-voice-capture.exe')
const require = createRequire(import.meta.url)
const RATE = 16000

export function startKeywordEngine({ keyword = '小伙伴', onHit, onStatus, keywordsThreshold = 0.25 } = {}) {
  const status = (x) => { try { onStatus?.(x) } catch { } }
  let stopped = false
  let child = null
  let keywordFile = ''
  let lastHit = 0
  let pending = Buffer.alloc(0)
  let spotter = null
  let stream = null
  let readyReported = false

  const stop = () => {
    if (stopped) return
    stopped = true
    try { child?.stdin?.end() } catch { }
    try { child?.kill() } catch { }
    child = null
    if (keywordFile) { try { unlinkSync(keywordFile) } catch { } keywordFile = '' }
  }

  try {
    if (!existsSync(CAPTURE_EXE)) throw new Error('capture helper missing')
    if (!existsSync(join(MODEL_DIR, 'tokens.txt'))) throw new Error('kws model missing')
    const { KeywordSpotter } = require('sherpa-onnx-node')
    const ctx = contextFromFiles(MODEL_DIR)
    const line = tokenizeKeyword(String(keyword || '小伙伴').trim() || '小伙伴', ctx, 'wake')
    keywordFile = join(tmpdir(), `screen-act-kws-${process.pid}-${Date.now()}.txt`)
    writeFileSync(keywordFile, line + '\n', 'utf8')
    const suffix = '-left-64'
    spotter = new KeywordSpotter({
      featConfig: { sampleRate: RATE, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: join(MODEL_DIR, `encoder-epoch-13-avg-2-chunk-8${suffix}.int8.onnx`),
          decoder: join(MODEL_DIR, `decoder-epoch-13-avg-2-chunk-8${suffix}.onnx`),
          joiner: join(MODEL_DIR, `joiner-epoch-13-avg-2-chunk-8${suffix}.int8.onnx`),
        },
        tokens: join(MODEL_DIR, 'tokens.txt'),
        numThreads: 1,
        provider: 'cpu',
        debug: 0,
      },
      keywordsFile: keywordFile,
      keywordsScore: 1.0,
      keywordsThreshold: Number.isFinite(Number(keywordsThreshold)) ? Math.max(0.01, Math.min(0.9, Number(keywordsThreshold))) : 0.25,
    })
    stream = spotter.createStream()
    child = spawn(CAPTURE_EXE, [], { cwd: CAPTURE_DIR, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  } catch (error) {
    stop()
    status({ ready: false, error: String(error?.message ?? error).slice(0, 240) })
    return { stop() { }, get running() { return false } }
  }

  child.stdout.on('data', (chunk) => {
    if (stopped) return
    pending = Buffer.concat([pending, chunk])
    const usable = pending.length - (pending.length % 4)
    if (usable < 4) return
    const slice = Buffer.from(pending.subarray(0, usable))
    pending = Buffer.from(pending.subarray(usable))
    const samples = new Float32Array(slice.buffer, slice.byteOffset, usable / 4)
    try {
      stream.acceptWaveform({ sampleRate: RATE, samples: new Float32Array(samples) })
      while (spotter.isReady(stream)) {
        spotter.decode(stream)
        const result = spotter.getResult(stream)
        if (result && result.keyword) {
          spotter.reset(stream)
          const now = Date.now()
          if (now - lastHit > 800) {
            lastHit = now
            try { onHit?.() } catch { }
          }
        }
      }
    } catch (error) {
      status({ ready: false, error: String(error?.message ?? error).slice(0, 240) })
      stop()
    }
  })
  let eline = ''
  child.stderr.on('data', (chunk) => {
    if (stopped) return
    eline += chunk.toString('utf8')
    let nl
    while ((nl = eline.indexOf('\n')) >= 0) {
      const line = eline.slice(0, nl).trim(); eline = eline.slice(nl + 1)
      if (!line) continue
      try {
        const msg = JSON.parse(line)
        if (msg.event === 'ready') { readyReported = true; status({ ready: true, aec: msg.aec === true, input: msg.input || '' }) }
        else if (msg.event === 'error') status({ ready: false, error: String(msg.message || msg.code || 'capture error').slice(0, 240) })
      } catch { }
    }
  })
  child.on('error', (error) => { if (!stopped) status({ ready: false, error: String(error?.message ?? error).slice(0, 240) }) })
  child.on('exit', () => {
    if (!stopped) status({ ready: false, error: readyReported ? 'capture exited' : 'capture failed' })
  })

  return { stop, get running() { return !stopped } }
}

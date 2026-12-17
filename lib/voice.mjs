/**
 * screen-act 语音底层 · Node 侧
 * 用 csc 按需编译 VoiceCapture.cs（输出到 LOCALAPPDATA/screen-act/voice），再驱动它录音/播放。
 */
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = join(here, 'voice', 'VoiceCapture.cs')
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'

function cacheDir() {
  return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act', 'voice')
}

export function ensureVoiceBuilt() {
  if (process.platform !== 'win32') throw new Error('语音只支持 Windows')
  if (!existsSync(CSC)) throw new Error('找不到 csc.exe（需要 .NET Framework 4.x）')
  const src = readFileSync(SOURCE)
  const hash = createHash('sha256').update(src).digest('hex').slice(0, 12)
  const dir = cacheDir()
  mkdirSync(dir, { recursive: true })
  const exe = join(dir, `voice-${hash}.exe`)
  if (existsSync(exe)) return exe
  try {
    execFileSync(CSC, ['/nologo', '/codepage:65001', '/target:exe', '/r:System.dll', `/out:${exe}`, SOURCE], { windowsHide: true, stdio: 'pipe' })
  } catch (error) {
    const msg = String(error?.stderr ?? error?.message ?? error).slice(0, 500)
    throw new Error(`语音底层编译失败：${msg}`)
  }
  if (!existsSync(exe)) throw new Error('语音底层编译失败：没有输出 exe')
  return exe
}

/** 录一段 16k mono WAV；说完静音或到 maxSeconds 后自动停。返回 wav 路径。 */
export function recordVoice({ maxSeconds = 15, threshold = 400, onChild } = {}) {
  const exe = ensureVoiceBuilt()
  const wav = join(tmpdir(), `screen-act-voice-${process.pid}-${Date.now()}.wav`)
  return new Promise((resolve) => {
    const child = spawn(exe, ['record', wav, String(maxSeconds), String(threshold)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    child.on('error', (e) => resolve({ ok: false, error: String(e?.message || e), wavPath: wav, child }))
    child.on('exit', (code) => {
      if (code === 0) resolve({ ok: true, wavPath: wav, text: out.trim(), child })
      else resolve({ ok: false, error: (err || out || `exit ${code}`).trim().slice(0, 300), wavPath: wav, child })
    })
    // 导出 child，热键可取消；exit 时置空由调用方管理
    recordVoice.lastChild = child
    try { if (typeof onChild === 'function') onChild(child) } catch { }
  })
}

/** 播放 WAV；返回 child（kill 掉就停）。 */
export function playWav(path) {
  const exe = ensureVoiceBuilt()
  return spawn(exe, ['play', path], { windowsHide: true, stdio: 'ignore' })
}

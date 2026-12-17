/**
 * screen-act · overlay 控制层
 *
 * 三层职责：
 *  1. 按需编译 Overlay.cs（csc，实测 ~211ms），按源码 hash 缓存 exe；
 *  2. 常驻进程管理（spawn / READY 等待 / 退出清理）；
 *  3. 坐标换算：截图坐标 → 屏幕物理坐标（用 UIA 的窗口矩形 + 截图尺寸）。
 *
 * 行协议（stdin）：POINT x y [label] | RIPPLE x y | STATUS text | CLEAR | QUIT
 */
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { readElements } from './uia.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = join(here, 'overlay', 'Overlay.cs')
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
const WEBVIEW = join(here, 'overlay', 'webview2')
const WEBVIEW_FILES = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll']
const refs = [
  '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
  `/r:${join(WEBVIEW, 'Microsoft.Web.WebView2.Core.dll')}`,
  `/r:${join(WEBVIEW, 'Microsoft.Web.WebView2.WinForms.dll')}`,
]

function cacheDir() {
  return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'screen-act', 'overlay')
}

function copyWebViewDeps(dir) {
  for (const name of WEBVIEW_FILES) {
    const src = join(WEBVIEW, name)
    const dst = join(dir, name)
    if (existsSync(src) && (!existsSync(dst) || readFileSync(dst).length !== readFileSync(src).length)) copyFileSync(src, dst)
  }
}

/** 编译（或复用缓存）。返回 exe 路径。 */
export function ensureBuilt() {
  if (process.platform !== 'win32') throw new Error('overlay 只支持 Windows')
  if (!existsSync(CSC)) throw new Error(`找不到 csc.exe：${CSC}（需要 .NET Framework 4.x）`)
  const src = readFileSync(SOURCE)
  const hash = createHash('sha256').update(src).digest('hex').slice(0, 12)
  const dir = cacheDir()
  mkdirSync(dir, { recursive: true })
  const exe = join(dir, `overlay-${hash}.exe`)
  if (existsSync(exe)) { copyWebViewDeps(dir); return exe }
  const res = spawnSyncSafe(CSC, ['/nologo', '/codepage:65001', '/target:winexe', `/out:${exe}`, ...refs, SOURCE])
  if (!existsSync(exe)) throw new Error(`overlay 编译失败：${res.slice(0, 400)}`)
  copyWebViewDeps(dir)
  return exe
}

function spawnSyncSafe(cmd, args) {
  try {
    execFileSync(cmd, args, { windowsHide: true, stdio: 'pipe' })
    return ''
  } catch (error) {
    return String(error?.stderr ?? error?.message ?? error)
  }
}

let session = null

/** 启动常驻 overlay（已启动则复用）。 */
export async function startOverlay(options = {}) {
  if (process.platform !== 'win32') throw new Error('overlay 只支持 Windows')
  if (session && session.alive()) {
    if (typeof options.onEvent === 'function') session.onEvent = options.onEvent
    return { started: false, pid: session.pid }
  }
  const exe = ensureBuilt()
  const logPath = options.log === true
    ? join(cacheDir(), 'overlay.log')
    : (options.logPath ?? '')
  const asset = join(here, 'overlay', 'assets')
  const child = spawn(exe, [asset], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  const ready = await new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error('overlay 启动超时（无 READY）')), 6000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buf += chunk
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        if (line === 'READY') { clearTimeout(timer); resolve(child.pid); continue }
        // overlay 往 stdout 回传的事件（SUBMIT base64 / STOP / HOTKEY_FAIL …）
        if (session && typeof session.onEvent === 'function') {
          try { session.onEvent(line) } catch { /* 不让事件处理影响读取 */ }
        }
      }
    })
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`overlay 提前退出 code=${code}`)) })
  }).catch((error) => { try { child.kill() } catch {} ; throw error })

  session = {
    proc: child,
    pid: child.pid,
    onEvent: typeof options.onEvent === 'function' ? options.onEvent : null,
    alive: () => child.exitCode === null && !child.killed,
    send(line) {
      if (!session || !this.alive()) return false
      try { child.stdin.write(line + '\n'); return true } catch { return false }
    },
    stop() {
      return new Promise((resolve) => {
        if (!this.alive()) return resolve(true)
        try { child.stdin.write('QUIT\n') } catch {}
        const t = setTimeout(() => { try { child.kill() } catch {} ; resolve(true) }, 1500)
        child.once('exit', () => { clearTimeout(t); resolve(true) })
      })
    },
  }
  return { started: true, pid: ready }
}

export function sendOverlay(line) {
  if (!session) return false
  return session.send(line)
}

export async function stopOverlay() {
  if (!session) return true
  const s = session
  session = null
  await s.stop()
  return true
}

export function overlayStatus() {
  return session ? { running: session.alive(), pid: session.pid } : { running: false, pid: null }
}

/**
 * 截图坐标 → 屏幕物理坐标。
 * Windows 窗口矩形含约 11px 不可见边框，截图只含可见部分，所以先扣边框再缩放。
 */
export async function shotToScreen(shot, sx, sy, windowTitle) {
  const sharp = (await import('sharp')).default
  const meta = await sharp(shot).metadata()
  const uia = await readElements({ window: windowTitle, maxElements: 1 })
  if (!uia.ok) throw new Error(`拿不到窗口矩形：${uia.error}`)
  const [wx, wy, ww, wh] = uia.windowRect
  let bx = 11
  let by = 11
  const dw = ww - meta.width
  const dh = wh - meta.height
  if (dw > 0 && dw < 60) bx = dw / 2
  if (dh > 0 && dh < 60) by = dh / 2
  const scaleX = meta.width / Math.max(1, ww - bx * 2)
  const scaleY = meta.height / Math.max(1, wh - by * 2)
  return {
    x: Math.round(wx + bx + sx / scaleX),
    y: Math.round(wy + by + sy / scaleY),
    scaleX,
    scaleY,
    windowRect: [wx, wy, ww, wh],
  }
}

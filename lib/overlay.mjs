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
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { readElements } from './uia.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const OVERLAY_PROTOCOL = 1
/** 纯解析：`HELLO N` → N；不合法 → null。 */
export function parseOverlayHello(line) {
  const m = /^HELLO\s+(\d+)\s*$/.exec(String(line || '').trim())
  return m ? Number(m[1]) : null
}
/** 纯判断：这行握手是不是当前插件能接受的版本。 */
export function checkOverlayHandshake(line) {
  const v = parseOverlayHello(line)
  if (v === null) return { ok: false, code: 'no-hello', version: null, want: OVERLAY_PROTOCOL }
  if (v !== OVERLAY_PROTOCOL) return { ok: false, code: 'version-mismatch', version: v, want: OVERLAY_PROTOCOL }
  return { ok: true, code: 'ok', version: v, want: OVERLAY_PROTOCOL }
}
const SOURCE = join(here, 'overlay', 'Overlay.cs')
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
const WINMETRICS = join(here, 'winmetrics.ps1')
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
  const sources = readdirSync(join(here, 'overlay')).filter((n) => n.endsWith('.cs')).sort().map((n) => join(here, 'overlay', n))
  const hash = createHash('sha256').update(sources.map((f) => f + '\n' + readFileSync(f, 'utf8')).join('\n')).digest('hex').slice(0, 12)
  const dir = cacheDir()
  mkdirSync(dir, { recursive: true })
  const exe = join(dir, `overlay-${hash}.exe`)
  if (existsSync(exe)) { copyWebViewDeps(dir); return exe }
  const res = spawnSyncSafe(CSC, ['/nologo', '/codepage:65001', '/target:winexe', `/out:${exe}`, ...refs, ...sources])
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
let lastOverlayError = ''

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
  // Stream 的 EPIPE 是异步 'error' 事件，try/catch 抓不到；插件停用/重载时 overlay 可能已退出，
  // 此时写 stdin（如 QUIT）若没有 error 监听会变成 uncaught exception，把整个 DSH host 带崩。
  // 这里吞掉流错误：子进程真的退出了，下面的 exit / alive() 仍会正常处理。
  child.stdin.on('error', () => {})
  child.stdout.on('error', () => {})
  child.stderr.on('error', () => {})
  child.stderr.resume()
  const ready = await new Promise((resolve, reject) => {
    let buf = ''
    let sawHello = false
    const timer = setTimeout(() => reject(new Error('overlay 启动超时（无 READY）')), 6000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buf += chunk
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        if (line.startsWith('HELLO ')) {
          const h = checkOverlayHandshake(line)
          if (!h.ok) {
            clearTimeout(timer)
            reject(new Error(h.code === 'version-mismatch'
              ? `overlay 协议版本不匹配：进程 v${h.version}，当前插件需要 v${OVERLAY_PROTOCOL}（已终止旧进程；再试一次会重新编译/启动）`
              : 'overlay 发了不合法的 HELLO 行（可能是旧版 exe 残留）'))
            try { child.kill() } catch { }
            return
          }
          sawHello = true
          continue
        }
        if (line === 'READY') {
          if (!sawHello) { clearTimeout(timer); reject(new Error('overlay 没有发 HELLO 协议版本握手（可能是旧版 exe 残留）')); try { child.kill() } catch { } ; return }
          clearTimeout(timer); resolve(child.pid); continue
        }
        // overlay 往 stdout 回传的事件（SUBMIT base64 / STOP / HOTKEY_FAIL …）
        if (session && typeof session.onEvent === 'function') {
          try { session.onEvent(line) } catch { /* 不让事件处理影响读取 */ }
        }
      }
    })
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`overlay 提前退出 code=${code}`)) })
  }).catch((error) => { try { child.kill() } catch {} ; lastOverlayError = String(error?.message || error); throw error })

  let stopping = false
  const onExitCallback = typeof options.onExit === 'function' ? options.onExit : null
  child.once('exit', (code, signal) => {
    if (stopping) return
    if (!session || session.pid !== child.pid) return
    lastOverlayError = `overlay 异常退出 code=${code}${signal ? ' signal=' + signal : ''}`
    if (onExitCallback) { try { onExitCallback({ code, signal: signal || '', pid: child.pid }) } catch { } }
  })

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
      stopping = true
      return new Promise((resolve) => {
        if (!this.alive()) return resolve(true)
        try { child.stdin.write('QUIT\n') } catch {}
        const t = setTimeout(() => { try { child.kill() } catch {} ; resolve(true) }, 1500)
        child.once('exit', () => { clearTimeout(t); resolve(true) })
      })
    },
  }
  lastOverlayError = ''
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

export function setOverlayLastError(message) { lastOverlayError = String(message || '') }

export function overlayStatus() {
  const base = session ? { running: session.alive(), pid: session.pid } : { running: false, pid: null }
  return { ...base, lastError: lastOverlayError }
}

/** 仅测试用：让假 ctx 测试能模拟「overlay 正在运行」，不启动真实进程。 */
export function __setOverlaySessionForTest(s) { session = s }

function findWebView2Version() {
  const keys = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKLM\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  ]
  for (const key of keys) {
    try {
      const out = execFileSync('reg', ['query', key, '/v', 'pv'], { windowsHide: true, stdio: 'pipe' }).toString('utf8')
      const m = out.match(/pv\s+REG_SZ\s+([\d.]+)/i)
      if (m) return m[1]
    } catch { }
  }
  for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]) {
    if (!base) continue
    try {
      const vs = readdirSync(join(base, 'Microsoft', 'EdgeWebView', 'Application')).filter((x) => /^\d+\./.test(x)).sort()
      if (vs.length) return vs[vs.length - 1]
    } catch { }
  }
  return ''
}

/** 启动前要用的两项运行时依赖：.NET Framework 4.x（csc）与 WebView2 Runtime。 */
export function checkRuntimeDeps() {
  const items = []
  const cscOk = existsSync(CSC)
  items.push({
    name: '.NET Framework 4.x', ok: cscOk,
    detail: cscOk ? 'csc.exe 已就绪' : '找不到 csc.exe',
    fix: cscOk ? '' : '安装 .NET Framework 4.x（https://dotnet.microsoft.com/download/dotnet-framework）后重开 DSH',
  })
  let wv = ''
  try { wv = findWebView2Version() } catch { }
  items.push({
    name: 'WebView2 Runtime', ok: !!wv,
    detail: wv ? '已安装 ' + wv : '未检测到',
    fix: wv ? '' : '安装 WebView2 Runtime Evergreen Bootstrapper：https://developer.microsoft.com/microsoft-edge/webview2/ ，装完重开 DSH',
  })
  return { ok: items.every((x) => x.ok), items }
}

/**
 * 截图坐标 → 屏幕物理坐标。
 * Windows 窗口矩形含约 11px 不可见边框，截图只含可见部分，所以先扣边框再缩放。
 */

function windowMetrics(hwnd) {
  return new Promise((resolve) => {
    if (!hwnd) return resolve(null)
    try {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WINMETRICS, String(hwnd)], { timeout: 8000, windowsHide: true }, (error, stdout) => {
        if (error) return resolve(null)
        const p = String(stdout || '').trim().split(/\s+/).map(Number)
        if (p.length >= 5 && p[4] > 0 && p[3] > p[1] && p[2] > p[0]) resolve({ left: p[0], top: p[1], right: p[2], bottom: p[3], dpi: p[4] })
        else resolve(null)
      })
    } catch { resolve(null) }
  })
}

/** 纯计算：截图坐标 → 屏幕物理坐标（可用单测覆盖）。frameRect=[left,top,w,h]；没有就退回旧启发式。 */
export function shotPointToScreen({ imageWidth, imageHeight, sx, sy, frameRect, windowRect }) {
  if (Array.isArray(frameRect) && frameRect[2] > 0 && frameRect[3] > 0) {
    const scaleX = imageWidth / frameRect[2]
    const scaleY = imageHeight / frameRect[3]
    return { x: Math.round(frameRect[0] + sx / scaleX), y: Math.round(frameRect[1] + sy / scaleY), scaleX, scaleY }
  }
  const [wx, wy, ww, wh] = windowRect
  let bx = 11
  let by = 11
  const dw = ww - imageWidth
  const dh = wh - imageHeight
  if (dw > 0 && dw < 60) bx = dw / 2
  if (dh > 0 && dh < 60) by = dh / 2
  const scaleX = imageWidth / Math.max(1, ww - bx * 2)
  const scaleY = imageHeight / Math.max(1, wh - by * 2)
  return { x: Math.round(wx + bx + sx / scaleX), y: Math.round(wy + by + sy / scaleY), scaleX, scaleY }
}

export async function shotToScreen(shot, sx, sy, windowTitle) {
  const sharp = (await import('sharp')).default
  const meta = await sharp(shot).metadata()
  const uia = await readElements({ window: windowTitle, maxElements: 1 })
  if (!uia.ok) throw new Error(`拿不到窗口矩形：${uia.error}`)
  const [wx, wy, ww, wh] = uia.windowRect
  // v0.56: 用 DWM 的可见 frame bounds（DWMWA_EXTENDED_FRAME_BOUNDS）与窗口 DPI，不再猜 11px 隐形边框。
  const m = uia.hwnd ? await windowMetrics(uia.hwnd) : null
  const base = { imageWidth: meta.width, imageHeight: meta.height, sx, sy, windowRect: [wx, wy, ww, wh] }
  if (m) {
    const frameRect = [m.left, m.top, m.right - m.left, m.bottom - m.top]
    return { ...shotPointToScreen({ ...base, frameRect }), windowRect: base.windowRect, frameRect, dpi: m.dpi }
  }
  return { ...shotPointToScreen(base), windowRect: base.windowRect, frameRect: null, dpi: 0 }
}

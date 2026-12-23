// screen-act window-level actions: list top-level windows and activate one safely.
// This exists so the model does NOT need to drop into pwsh Win32 EnumWindows / ShowWindow /
// SetForegroundWindow hacks just to bring a background window (tray QQ etc.) back.
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const DEFAULT_SCRIPT = join(here, 'windows.ps1')
const TRAY_SCRIPT = join(here, 'tray.ps1')

export function createWindowOps({ script = DEFAULT_SCRIPT, timeoutMs = 15000, powershell = process.env.SCREEN_ACT_UIA_PS || 'powershell.exe' } = {}) {
  function run(op, args = {}, signal) {
    if (signal?.aborted) return Promise.resolve({ ok: false, op, error: 'aborted' })
    const argv = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Op', op]
    if (args.title) argv.push('-Title', String(args.title))
    if (args.id) argv.push('-Id', String(args.id))
    return new Promise((resolve) => {
      execFile(powershell, argv, { encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024, ...(signal ? { signal } : {}) }, (error, stdout, stderr) => {
        if (signal?.aborted || error?.name === 'AbortError') { resolve({ ok: false, op, error: 'aborted' }); return }
        const text = String(stdout || '').trim()
        let parsed = null
        if (text) { try { parsed = JSON.parse(text) } catch { /* handled below */ } }
        if (parsed) { resolve(parsed); return }
        resolve({
          ok: false, op, error: error ? 'window-ops-run-failed' : 'window-ops-bad-output',
          detail: [error?.message, String(stderr || '').slice(0, 500), text.slice(0, 300)].filter(Boolean).join(' | ').slice(0, 1200),
        })
      })
    })
  }

  async function list(signal) {
    const r = await run('list', {}, signal)
    if (!r || r.ok !== true) return { ...r, act: 'windows', ok: false, error: r?.error || 'windows-failed' }
    return { ...r, ok: true, act: 'windows' }
  }

  // Try to restore a hidden/minimized app through its tray icon (the app's own "show main window" path).
  // windows.ps1 ShowWindow can only reveal the hidden Chromium shell (white 800×600 for QQ).
  function runTray(proc, signal) {
    if (signal?.aborted) return Promise.resolve({ ok: false, error: 'aborted' })
    const argv = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', TRAY_SCRIPT, '-Proc', String(proc || '')]
    return new Promise((resolve) => {
      execFile(powershell, argv, { encoding: 'utf8', timeout: 25000, windowsHide: true, maxBuffer: 2 * 1024 * 1024, ...(signal ? { signal } : {}) }, (error, stdout, stderr) => {
        if (signal?.aborted || error?.name === 'AbortError') { resolve({ ok: false, error: 'aborted' }); return }
        const text = String(stdout || '').trim()
        let parsed = null
        if (text) { try { parsed = JSON.parse(text) } catch { } }
        if (parsed) { resolve(parsed); return }
        resolve({ ok: false, error: 'tray-bad-output', detail: [error?.message, String(stderr || '').slice(0, 400), text.slice(0, 300)].filter(Boolean).join(' | ').slice(0, 900) })
      })
    })
  }

  async function activate(action = {}, signal) {
    if (!action.window && !action.windowId) {
      return { ok: false, act: 'activate', error: 'window-required', hint: '用 act:"windows" 看列表，再按 window 标题片段或 windowId 指定要激活的窗口。' }
    }
    // S2: hidden/minimized windows first get their app's own tray-icon "show" path.
    if (action.windowId) {
      try {
        const l0 = await list(signal)
        const t0 = (l0.windows || []).find((w) => String(w.id).toLowerCase() === String(action.windowId).toLowerCase())
        if (t0 && (t0.visible === false || t0.minimized === true) && t0.process) {
          const tray = await runTray(t0.process, signal)
          if (tray && tray.ok === true) {
            const l1 = await list(signal)
            const bits = String(tray.window || '').split('|')
            const w1 = (l1.windows || []).find((w) => w.id === bits[0])
            if (w1) {
              return {
                ok: true, act: 'activate', engine: 'window', method: 'tray-icon',
                foreground: w1.foreground === true, via: 'tray-icon', tray,
                target: { id: w1.id, title: w1.title, pid: w1.pid, process: w1.process, x: w1.x, y: w1.y, w: w1.w, h: w1.h, visible: w1.visible, minimized: w1.minimized, enabled: w1.enabled },
                note: '这个窗口原先隐藏/最小化：已通过托盘图标（系统隐藏图标面板）唤回真正的主窗口 ' + String(w1.id || '') + '（' + String(w1.w || '?') + '×' + String(w1.h || '?') + '）。ShowWindow 恢复的隐藏壳可能是白屏，这条走的是应用自己的恢复入口。',
              }
            }
          }
        }
      } catch { }
    }
    const r = await run('activate', { title: action.windowId ? '' : action.window, id: action.windowId || '' }, signal)
    if (!r || r.ok !== true) return { ...r, act: 'activate', ok: false }
    const hiddenBefore = !!(r.target && (r.target.visible === false || r.target.minimized === true))
    return {
      ...r, ok: true, act: 'activate',
      ...(hiddenBefore ? { note: '这个窗口原来是隐藏/最小化的。有的 Electron 托盘应用被 ShowWindow 恢复后可能是白屏/空壳：接着 screenshot/OCR 要是 0 行或白屏，不要反复 activate、也不要连查几十次进程/日志；试试点一下它的任务栏图标（或 Win+数字）一次，还不行就停下告诉用户。' } : {}),
    }
  }

  async function openUrl(action = {}, signal) {
    const url = String(action?.url || '').trim()
    if (!/^https?:\/\//i.test(url)) return { ok: false, act: 'openUrl', error: 'invalid-url', hint: 'openUrl 只接受 http(s) URL。' }
    if (signal?.aborted) return { ok: false, act: 'openUrl', error: 'aborted' }
    return await new Promise((resolve) => {
      let done = false
      const finish = (v) => { if (!done) { done = true; resolve(v) } }
      try {
        const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true })
        child.once('error', (e) => finish({ ok: false, act: 'openUrl', error: 'open-url-failed', detail: String(e?.message || e).slice(0, 400) }))
        child.once('spawn', () => { try { child.unref() } catch { }; finish({ ok: true, act: 'openUrl', url, engine: 'window', observationMode: 'none', note: '已交给系统默认浏览器打开 URL（异步）；稍后用 windows / screenshot 确认。' }) })
        setTimeout(() => finish({ ok: true, act: 'openUrl', url, engine: 'window', observationMode: 'none', note: '已请求系统打开 URL（未收到子进程反馈）。' }), 1500)
      } catch (e) { finish({ ok: false, act: 'openUrl', error: 'open-url-failed', detail: String(e?.message || e).slice(0, 400) }) }
    })
  }

  return { list, activate, openUrl }
}

/**
 * v0.33 · CUA 截图空白兜底
 *
 * 某些窗口（典型是远程会议/受保护窗口）的 CUA 截图会整张空白或全透明。
 * 这时用本地 GDI 再抓一次：优先 PrintWindow(PW_RENDERFULLCONTENT)，不行再屏幕 BitBlt。
 * 只做 OCR 的补图；不改变 CUA 的授权与输入边界。
 */
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'

const here = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(here, 'gdi-capture.ps1')

/** 判断一张截图是不是“空白/透明”：用于决定是否启用本地 GDI 重截。 */
export async function analyzeShotForBlank(shot) {
  if (typeof shot !== 'string' || !shot.trim()) return { blank: false, error: 'no-shot' }
  try {
    const meta = await sharp(shot).metadata()
    const { data, info } = await sharp(shot)
      .resize(64, 64, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const total = info.width * info.height
    let transparent = 0
    let min = 255, max = 0
    let sum = 0
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3]
      if (a < 16) { transparent++; continue }
      const lum = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
      if (lum < min) min = lum
      if (lum > max) max = lum
      sum += lum
    }
    const opaque = total - transparent
    if (opaque === 0) return { blank: true, reason: 'transparent', width: meta.width, height: meta.height }
    const range = max - min
    const mean = sum / opaque
    return {
      blank: range <= 7,
      reason: range <= 7 ? 'uniform' : 'content',
      width: meta.width,
      height: meta.height,
      transparentRatio: Math.round((transparent / total) * 1000) / 1000,
      lumaRange: Math.round(range * 10) / 10,
      lumaMean: Math.round(mean * 10) / 10,
    }
  } catch (error) {
    return { blank: false, error: String(error?.message ?? error).slice(0, 200) }
  }
}

/** 跑一次 PowerShell helper 抓图；返回 {ok,method,path,title,windowRect,...}。 */
export function captureGdiWindow({ titleLike = '', outPath = '' } = {}) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') { resolve({ ok: false, error: 'only-windows' }); return }
    const out = outPath || join(tmpdir(), `screenact-gdi-${Date.now()}-${randomUUID().slice(0, 8)}.png`)
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-TitleLike', String(titleLike || ''), '-Out', out]
    execFile('powershell.exe', args, { timeout: 15000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const text = String(stdout ?? '').trim()
      const line = text.split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop()
      if (!line) {
        resolve({ ok: false, error: String(error?.message || stderr || 'gdi-capture: no output').slice(0, 300) })
        return
      }
      try {
        const parsed = JSON.parse(line)
        if (parsed.ok && outPath === '' && parsed.path) parsed.path = parsed.path
        resolve(parsed)
      } catch (e) {
        resolve({ ok: false, error: String(e?.message ?? e).slice(0, 200) })
      }
    })
  })
}

/**
 * CUA 截图空白时试本地 GDI 兜底。
 * @returns {Promise<{used:boolean,path?:string,method?:string,title?:string,windowRect?:number[],foreground?:boolean,error?:string,blank?:object}>}
 */
export async function captureGdiFallback({ titleLike = '', shot = '' } = {}) {
  try {
    const captured = await captureGdiWindow({ titleLike: titleLike || '' })
    if (!captured || !captured.ok) return { used: false, error: captured?.error || 'capture-failed', titleLike: titleLike || '' }
    const probe = await analyzeShotForBlank(captured.path)
    if (probe.blank) return { used: false, error: 'captured-blank', title: captured.title, method: captured.method, path: captured.path, windowRect: captured.windowRect }
    return {
      used: true,
      path: captured.path,
      method: captured.method,
      title: captured.title,
      className: captured.className,
      hwnd: captured.hwnd,
      windowRect: captured.windowRect,
      foreground: captured.foreground,
      // For debugging: original CUA image and fallback analysis are not echoed as text.
      blankProbe: await analyzeShotForBlank(shot).catch(() => undefined),
    }
  } catch (error) {
    return { used: false, error: String(error?.message ?? error).slice(0, 300) }
  }
}

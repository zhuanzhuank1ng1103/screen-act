// Generic semantic action: locate visible text (OCR) and click it, or type at it.
// App-agnostic: works on any window; no hard-coded coordinates or app names.
import { unlink } from 'node:fs/promises'
import { captureGdiWindow } from '../lib/gdi-capture.mjs'
import { look } from '../lib/ocr.mjs'

const low = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '')

// Prefer an exact/short UI label over a long sentence that merely contains the text
// (e.g. clicking "我的手机" must pick the contact row, not a chat message mentioning 我的手机).
export function rankTextMatches(lines = [], wanted = '') {
  const target = low(wanted)
  if (!target) return []
  const score = (s) => {
    const v = low(s)
    if (v === target) return 4
    if (v.startsWith(target)) return 3
    if (v.endsWith(target)) return 2
    return v.includes(target) ? 1 : 0
  }
  return (Array.isArray(lines) ? lines : [])
    .map((l, i) => ({ l, i, sc: score(l?.text || '') }))
    .filter((x) => x.sc > 0)
    .sort((a, b) => b.sc - a.sc || String(a.l?.text || '').length - String(b.l?.text || '').length || a.i - b.i)
    .map((x) => x.l)
}


/** Read current screen text through GDI capture + local OCR (same path as clickText). Returns {ok,text,lines,width,height}. */
export async function readScreenText(windowTitle = '') {
  let path = ''
  try {
    let cap = await captureGdiWindow({ titleLike: windowTitle ? String(windowTitle) : '' })
    if ((!cap || !cap.ok) && windowTitle) cap = await captureGdiWindow({ titleLike: '' })
    if (!cap?.ok || !cap.path) return { ok: false, error: 'capture-failed', detail: String(cap?.error || '').slice(0, 300) }
    path = cap.path
    const o = await look(path, {})
    const lines = Array.isArray(o?.lines) ? o.lines : []
    return { ok: true, text: lines.map((l) => String(l?.text || '')).join('\n'), lines, width: o.width, height: o.height }
  } catch (error) {
    return { ok: false, error: 'ocr-failed', detail: String(error?.message ?? error).slice(0, 300) }
  } finally { if (path) { try { await unlink(path) } catch { } } }
}

/**
 * action: { text, window?, index?, value?, replace?, submit?, button?, count? }
 * - text 是目标文字（含即可，忽略空白/大小写）
 * - 若给 value，则改为“在该文字位置输入 value”（replace/submit 同 type）
 * 返回与普通视觉 click/type 相同的结果结构（含 blocks/screenshot），note 里说明按文字定位。
 */
export async function clickTextAction(action, { visual, signal } = {}) {
  const wanted = String(action?.text ?? '').trim()
  if (!wanted) return { ok: false, act: 'clickText', error: 'text-required', hint: 'clickText 需要 text：要点击（或输入）的文字。' }
  if (!visual || typeof visual.execute !== 'function') return { ok: false, act: 'clickText', error: 'visual-unavailable' }

  let screenshotPath = ''
  let captured = null
  let ocr = null
  try {
    captured = await captureGdiWindow({ titleLike: action.window ? String(action.window) : '' })
    if (!captured?.ok || !captured.path) {
      return { ok: false, act: 'clickText', error: 'capture-failed', detail: String(captured?.error || 'gdi capture failed').slice(0, 300), hint: '先确认目标窗口在前台（可用 activate），或给 window 标题片段。' }
    }
    screenshotPath = captured.path
    ocr = await look(screenshotPath, {})
    const lines = Array.isArray(ocr?.lines) ? ocr.lines : []
    const matches = rankTextMatches(lines, wanted)
    if (!matches.length) {
      return {
        ok: false, act: 'clickText', error: 'text-not-found',
        text: wanted,
        observed: lines.map((l) => l.text).join(' / ').slice(0, 400),
        hint: '画面里没找到含这段文字的 OCR 结果。可以先 wait/expect 等它出现，再用准确文字重试。',
      }
    }
    const maxIndex = matches.length - 1
    const idx = Math.max(0, Math.min(maxIndex, Number.isFinite(Number(action.index)) ? Math.trunc(Number(action.index)) : 0))
    const line = matches[idx]
    const width = Number(ocr.width) || Number(captured.width) || 0
    const height = Number(ocr.height) || Number(captured.height) || 0
    if (!(width > 0 && height > 0) || !Number.isFinite(Number(line.x)) || !Number.isFinite(Number(line.y))) {
      return { ok: false, act: 'clickText', error: 'bad-position', text: wanted, hint: 'OCR 有命中但坐标不可用；可以改用 screenshot + 手动坐标。' }
    }
    const position = [Math.round(Number(line.x) / width * 1000), Math.round(Number(line.y) / height * 1000)]
    const wantType = action.value !== undefined && action.value !== null
    const args = wantType
      ? { act: 'type', position, value: String(action.value), replace: action.replace === true, submit: action.submit === true }
      : { act: 'click', position, button: action.button === 'right' ? 'right' : 'left', count: action.count === 2 ? 2 : 1 }
    if (action.__signal) args.__signal = action.__signal
    const r = await visual.execute(args)
    if (!r || r.ok !== true) return r
    r.matched = { text: String(line.text || ''), count: matches.length, index: idx }
    r.via = 'ocr-text'
    r.note = `按文字 ${JSON.stringify(wanted)} 定位${wantType ? '并输入' : '并点击'}（OCR 命中「${String(line.text || '').slice(0, 40)}」${matches.length > 1 ? `，共 ${matches.length} 处，选第 ${idx + 1} 处` : ''}）。`
    return r
  } catch (error) {
    return { ok: false, act: 'clickText', error: 'click-text-failed', detail: String(error?.message ?? error).slice(0, 500) }
  } finally {
    if (screenshotPath) { try { await unlink(screenshotPath) } catch { } }
  }
}

// Generic, app-agnostic script runner for screen_action.
// The LLM writes a small plan once (steps + generic expectations); this runner executes it
// in one tool call, waits for expected UI state, and stops immediately on a failed step.
// No per-app branches: assertions are window titles / UIA text / OCR text only.
import { unlink } from 'node:fs/promises'
import { captureGdiWindow } from '../lib/gdi-capture.mjs'
import { look } from '../lib/ocr.mjs'

export const MAX_SCRIPT_STEPS = 8
const DEFAULT_TIMEOUT_MS = 2500
const DEFAULT_INTERVAL_MS = 350

const low = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '')
const asList = (v) => Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : (typeof v === 'string' && v.trim() ? [v.trim()] : [])

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return }
    const onAbort = () => { clearTimeout(t); resolve() }
    const t = setTimeout(() => { try { signal?.removeEventListener?.('abort', onAbort) } catch { } resolve() }, ms)
    try { signal?.addEventListener?.('abort', onAbort, { once: true }) } catch { }
  })
}

export function describeExpect(expect) {
  if (!expect || typeof expect !== 'object') return ''
  const parts = []
  if (expect.windowTitle) parts.push('窗口标题含 ' + JSON.stringify(expect.windowTitle))
  const any = [...asList(expect.anyText), ...asList(expect.text)]
  if (any.length) parts.push('屏幕文字任一个出现：' + any.map((x) => JSON.stringify(x)).join(' / '))
  const all = asList(expect.allText)
  if (all.length) parts.push('屏幕文字全部出现：' + all.map((x) => JSON.stringify(x)).join(' / '))
  return parts.join('；')
}

function textVerdict(hay, expect) {
  const any = [...asList(expect.anyText), ...asList(expect.text)]
  const all = asList(expect.allText)
  const misses = []
  let ok = true
  if (any.length && !any.some((t) => hay.includes(low(t)))) { ok = false; misses.push('没有看到任一个: ' + any.join(' / ')) }
  if (all.length && !all.every((t) => hay.includes(low(t)))) { ok = false; misses.push('没有全部看到: ' + all.join(' / ')) }
  return { ok, misses, count: any.length + all.length }
}

async function checkOnce(expect, step, ctx) {
  const { uia, windowOps, signal } = ctx
  let titleSeen = ''
  if (expect.windowTitle) {
    try {
      const r = await windowOps?.list?.(signal)
      const ws = Array.isArray(r?.windows) ? r.windows : []
      const titles = ws.map((w) => String(w?.title || ''))
      const want = asList(expect.windowTitle)
      const found = want.some((t) => titles.some((x) => low(x).includes(low(t))))
      titleSeen = titles.filter(Boolean).slice(0, 14).join(' / ').slice(0, 300)
      if (!found) return { ok: false, observed: '窗口标题不含 ' + JSON.stringify(want.join(' / ')) + '；当前标题：' + titleSeen }
    } catch (e) { /* fall through to text checks; windowOps failure should not crash a script */ }
  }

  const hasTextCond = !!(expect.text || expect.anyText || expect.allText)
  if (!hasTextCond) return { ok: true, observed: 'window-title ok' }

  const win = String(expect.window || step.window || '').trim()
  let saw = ''

  // 1) UIA text (cheap, semantic)
  if (win && uia && typeof uia.observe === 'function') {
    try {
      const ob = await uia.observe({ window: win })
      if (ob?.ok === true && Array.isArray(ob.elements)) {
        saw = ob.elements.map((e) => [e?.name, e?.value].filter(Boolean).join(' ')).join('\n')
        const v = textVerdict(low(saw), expect)
        if (v.ok) return { ok: true, source: 'uia', observed: saw.slice(0, 300) }
      }
    } catch { }
  }

  // 2) screenshot OCR fallback (works for WebView/canvas apps that expose no UIA)
  if (!signal?.aborted) {
    let path = ''
    try {
      let cap = await captureGdiWindow({ titleLike: win })
      if ((!cap || !cap.ok) && win) cap = await captureGdiWindow({ titleLike: '' })
      if (cap?.ok && cap.path) {
        path = cap.path
        const o = await look(path, {})
        const lines = Array.isArray(o?.lines) ? o.lines : []
        saw = lines.map((l) => String(l?.text || '')).join('\n')
        const v = textVerdict(low(saw), expect)
        if (v.ok) return { ok: true, source: 'ocr', observed: saw.slice(0, 300) }
      }
    } catch { }
    finally { if (path) { try { await unlink(path) } catch { } } }
  }

  return { ok: false, observed: saw.slice(0, 300) || '画面里没读到文字' }
}

export async function waitForExpect(expect, step, ctx) {
  const timeoutMs = Math.max(200, Math.min(Number(expect.timeoutMs) || DEFAULT_TIMEOUT_MS, 15000))
  const intervalMs = Math.max(120, Math.min(Number(expect.intervalMs) || DEFAULT_INTERVAL_MS, 2000))
  const started = Date.now()
  let last = { ok: false, observed: '还没有检查' }
  while (Date.now() - started < timeoutMs) {
    if (ctx.signal?.aborted) return { ok: false, error: 'aborted', observed: last.observed || '', ms: Date.now() - started }
    last = await checkOnce(expect, step, ctx)
    if (last.ok) return { ...last, ms: Date.now() - started }
    const left = timeoutMs - (Date.now() - started)
    if (left <= 0) break
    await sleep(Math.min(intervalMs, left), ctx.signal)
  }
  return { ...last, ok: false, timeout: true, ms: Date.now() - started }
}

export async function runScriptAction({ action, runStep, uia, windowOps, signal }) {
  const steps = Array.isArray(action.steps) ? action.steps : []
  if (!steps.length) return { ok: false, act: 'script', error: 'steps-required', hint: 'script 需要 steps:[{act:...}, ...]，最多 8 步。' }
  if (steps.length > MAX_SCRIPT_STEPS) return { ok: false, act: 'script', error: 'too-many-steps', hint: `一次最多 ${MAX_SCRIPT_STEPS} 步；请拆成多个 script 调用。` }

  const reports = []
  let lastResult = null
  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) return { ok: false, act: 'script', error: 'aborted', steps: reports, substeps: reports.length }
    const raw = steps[i]
    const step = raw && typeof raw === 'object' ? (raw.do && typeof raw.do === 'object' ? raw.do : raw) : null
    if (!step || typeof step !== 'object' || typeof step.act !== 'string') {
      return { ok: false, act: 'script', error: 'step-invalid', failedStep: i + 1, hint: 'step 需要 act；或写成 {do:{act:...}, expect:{...}}。', steps: reports, substeps: reports.length }
    }
    if (step.act === 'script') {
      return { ok: false, act: 'script', error: 'nested-script', failedStep: i + 1, hint: 'script 不能嵌套 script。', steps: reports, substeps: reports.length }
    }
    const retry = Math.max(0, Math.min(3, Number.isFinite(Number(raw?.retry)) ? Math.trunc(Number(raw.retry)) : 0))
    const expect = raw && typeof raw === 'object' ? raw.expect : null
    const report = {
      i: i + 1,
      act: String(step.act || ''),
      ok: false,
      ms: null,
      attempts: 0,
      title: typeof raw?.title === 'string' ? raw.title.slice(0, 80) : (typeof raw?.label === 'string' ? raw.label.slice(0, 80) : ''),
    }
    let passed = false
    for (let attempt = 0; attempt <= retry; attempt++) {
      delete report.error; delete report.hint; delete report.detail; delete report.expect
      report.attempts = attempt + 1
      let r
      const callStep = { ...step }; delete callStep.expect; delete callStep.retry; delete callStep.title; delete callStep.label
      try { r = await runStep(callStep, { signal }) } catch (e) { r = { ok: false, act: step.act, error: 'step-exception', detail: String(e?.message ?? e).slice(0, 500) } }
      lastResult = r
      const ok = r?.ok === true
      report.ok = ok
      report.ms = Number.isFinite(Number(r?.ms)) ? Math.round(Number(r.ms)) : null
      if (!ok) {
        report.error = String(r?.error || 'step-failed')
        report.hint = String(r?.hint || '').slice(0, 300)
        report.detail = String(r?.detail || '').slice(0, 300)
        if (attempt < retry) { await sleep(250, signal); continue }
        reports.push(report)
        return {
          ok: false, act: 'script', engine: 'script', error: 'script-step-failed', failedStep: i + 1,
          steps: reports, substeps: reports.length,
          hint: `第 ${i + 1} 步（${report.act}）失败（${report.error}${retry ? '，已重试 ' + retry + ' 次' : ''}）；已立即停止，后面的步骤没有执行。请根据结果决定重试或告诉用户。`,
        }
      }
      if (expect && typeof expect === 'object') {
        const what = describeExpect(expect)
        const ev = await waitForExpect(expect, step, { uia, windowOps, signal })
        report.expect = { ok: ev.ok === true, what, ms: ev.ms ?? null, observed: String(ev.observed || '').slice(0, 300) }
        if (!ev.ok) {
          if (ev.error === 'aborted') { reports.push(report); return { ok: false, act: 'script', error: 'aborted', steps: reports, substeps: reports.length } }
          if (attempt < retry) { await sleep(250, signal); continue }
          reports.push(report)
          return {
            ok: false, act: 'script', engine: 'script', error: 'expect-timeout', failedStep: i + 1,
            steps: reports, substeps: reports.length,
            hint: `第 ${i + 1} 步之后的等待条件超时：${what || '（没有可检查的条件）'}${retry ? '，已重试 ' + retry + ' 次' : ''}；已立即停止，后面的步骤没有执行。请根据结果重试或告诉用户卡在这里。`,
          }
        }
      }
      passed = true
      break
    }
    reports.push(report)
    if (!passed) return { ok: false, act: 'script', error: 'script-step-failed', failedStep: i + 1, steps: reports, substeps: reports.length }
  }
  const finalBlocks = (Array.isArray(lastResult?.blocks) ? lastResult.blocks : []).filter((b) => b && String(b.type || '').toLowerCase().includes('image'))
  return {
    ok: true, act: 'script', engine: 'script',
    substeps: reports.length, steps: reports,
    blocks: finalBlocks,
    observationMode: finalBlocks.length ? 'screenshot' : 'none',
  }
}

// screen-act UIA semantic adapter (isolated prototype, not live).
// Uses Windows UI Automation through PowerShell; no screenshots, no model calls.
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const DEFAULT_SCRIPT = join(here, 'uia.ps1')

const UIA_ACTS = new Set(['observe', 'invoke', 'setvalue'])

export function actionableCountOf(elements = []) {
  return elements.filter((e) => e && (e.invokable === true || e.settable === true)).length
}

// Stable-ish state token for before/after comparison (prototype: fields that exist today).
export function fingerprint(elements = []) {
  return elements.map((e) => [e.type, e.name, e.aid, e.value, e.enabled === false ? 0 : 1].join('|')).join('\n')
}

function toRaw(value) {
  if (value === undefined || value === null) return ''
  return String(value)
}

export function createUiaAdapter({ script = DEFAULT_SCRIPT, timeoutMs = 20000, powershell = process.env.SCREEN_ACT_UIA_PS || 'powershell.exe' } = {}) {
  function run(op, args = {}, signal) {
    if (signal?.aborted) return Promise.resolve({ ok: false, op, error: 'aborted' })
    const argv = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Op', op]
    if (args.window !== undefined && args.window !== '') argv.push('-Title', toRaw(args.window))
    if (args.type !== undefined && args.type !== '') argv.push('-Type', toRaw(args.type))
    if (args.name !== undefined && args.name !== '') argv.push('-Name', toRaw(args.name))
    if (args.automationId !== undefined && args.automationId !== '') argv.push('-Aid', toRaw(args.automationId))
    if (args.index !== undefined && args.index !== null && Number.isFinite(Number(args.index))) argv.push('-Index', String(Math.trunc(Number(args.index))))
    if (args.value !== undefined && args.value !== null) argv.push('-Value', toRaw(args.value))
    if (args.requireUnambiguous === true) argv.push('-RequireUnambiguous')
    return new Promise((resolve) => {
      execFile(powershell, argv, { encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024, ...(signal ? { signal } : {}) }, (error, stdout, stderr) => {
        if (signal?.aborted || error?.name === 'AbortError') { resolve({ ok: false, op, error: 'aborted' }); return }
        const text = String(stdout || '').trim()
        let parsed = null
        if (text) {
          try { parsed = JSON.parse(text) } catch { /* handled below */ }
        }
        if (parsed) { resolve(parsed); return }
        resolve({
          ok: false,
          op,
          error: error ? 'uia-run-failed' : 'uia-bad-output',
          detail: [error?.message, String(stderr || '').slice(0, 500), text.slice(0, 300)].filter(Boolean).join(' | ').slice(0, 1200),
        })
      })
    })
  }

  function normalizeObserve(raw) {
    const elements = Array.isArray(raw?.elements) ? raw.elements : []
    const count = Number.isFinite(Number(raw?.count)) ? Number(raw.count) : elements.length
    const actionableCount = actionableCountOf(elements)
    return {
      ...raw,
      ok: raw?.ok === true,
      act: 'observe',
      count,
      elements,
      actionableCount,
      hasUia: raw?.ok === true && count > 0,
      uiaActionable: actionableCount > 0,
    }
  }

  async function observe(action = {}) {
    const raw = await run('observe', { window: action.window }, action.__signal)
    return normalizeObserve({ ...raw, window: raw?.window || action.window })
  }

  async function execute(action = {}) {
    if (!UIA_ACTS.has(action.act)) {
      return { ok: false, act: action.act, error: 'uia-bad-action', detail: 'uia adapter supports observe/invoke/setvalue' }
    }
    if (action.act === 'observe') return observe(action)
    if (!action.window) return { ok: false, act: action.act, error: 'window-title-required' }
    const hasIndex = action.index !== undefined && action.index !== null && Number.isFinite(Number(action.index))
    const raw = await run(action.act, { window: action.window, type: action.type, name: action.name, automationId: action.automationId, index: hasIndex ? action.index : undefined, value: action.value, requireUnambiguous: !hasIndex }, action.__signal)
    const elements = Array.isArray(raw?.elements) ? raw.elements : []
    const actionableCount = actionableCountOf(elements)
    return {
      ...raw,
      window: raw?.window || action.window,
      ok: raw?.ok === true,
      act: action.act,
      ...(raw?.ok === true && action.act === 'setvalue' ? { requestedValue: String(action.value ?? '') } : {}),
      count: Number.isFinite(Number(raw?.count)) ? Number(raw.count) : elements.length,
      elements,
      actionableCount,
      hasUia: raw?.ok === true,
      uiaActionable: actionableCount > 0,
    }
  }

  return { name: 'uia', run, observe, execute }
}

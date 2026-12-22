// task-phase: one small, pure mapping used by the host plugin's task feedback layer.
// The renderer keeps its existing LOOK modes/colors; we only give them new phase meaning:
//   看 = OCR colour (mint by default), 动 = NATIVE colour (pink by default)
//   等 = WAITING, 成 = HINT, 错/接管 = TAKEOVER
// Overlay owns the TTL/fade (ShowLook resets hideAt), so this module has no timers and no cleanup
// requirements of its own. It intentionally carries no typed values or file paths.
export const PHASE = Object.freeze({
  SEEING: 'seeing',
  ACTING: 'acting',
  WAITING: 'waiting',
  DONE: 'done',
  ERROR: 'error',
})

export const PHASE_TO_LOOK = Object.freeze({
  seeing: 'OCR',
  acting: 'NATIVE',
  waiting: 'WAITING',
  done: 'DONE',
  error: 'TAKEOVER',
})

// short enough for quick UIA calls; a real next call simply extends/replaces the state.
export const PHASE_TTL = Object.freeze({
  seeing: 1200,
  acting: 1800,
  waiting: 6000,
  done: 700,
  error: 3500,
})

const ACT_PHASE = Object.freeze({
  observe: PHASE.SEEING,
  screenshot: PHASE.SEEING,
  read_image: PHASE.SEEING,
  invoke: PHASE.ACTING,
  setvalue: PHASE.ACTING,
  click: PHASE.ACTING,
  type: PHASE.ACTING,
  key: PHASE.ACTING,
  scroll: PHASE.ACTING,
  drag: PHASE.ACTING,
  wait: PHASE.WAITING,
})

/** Map a screen_action act name to a task phase. Unknown acts are operations (acting). */
export function phaseForAct(act) {
  return ACT_PHASE[String(act ?? '')] || PHASE.ACTING
}

/**
 * Decide whether a screen_action batch result was successful. The tool reports failures as an
 * accepted text block ("screen_action 失败 · act=… · error=…"), not necessarily isError=true, so
 * both shapes are checked. No tool is invoked here.
 */
export function screenActionOutcome(decision, result) {
  const content = Array.isArray(decision?.content) ? decision.content : Array.isArray(result?.content) ? result.content : []
  const text = content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
  // DSH 在工具执行中被中止时返回 isError:「Error: tool call aborted」而不是我们的中文结果；
  // 这仍然算「用户让路/新指示打断」，不能当失败错误气泡。
  if (/^\s*Error:\s*tool call aborted/i.test(text) || result?.error?.info?.name === 'AbortError') {
    return { ok: false, error: 'aborted', aborted: true }
  }
  if (!decision || decision.kind !== 'accept' || result?.isError === true) return { ok: false, error: 'tool-error' }
  const m = /screen_action 失败\s*·\s*act=([^\s·]+)\s*·\s*error=([^\s]+)/.exec(text)
  if (m) {
    const out = { ok: false, error: m[2] }
    if (m[2] === 'aborted') out.aborted = true
    if (m[2] === 'ambiguous') {
      out.ambiguous = true
      const cnt = /(\d+)\s*个匹配控件/.exec(text)
      if (cnt) out.targetCount = Number(cnt[1])
      const cr = /\[candidateRects=([^\]]+)\]/.exec(text)
      if (cr) out.candidateRects = cr[1].split(';').map((s) => s.split(',').map(Number)).filter((a) => a.length === 4 && a.every(Number.isFinite))
    }
    return out
  }
  const out = { ok: true }
  const hit = /\[hit=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)\]/.exec(text)
  if (hit) out.hitRect = hit.slice(1, 5).map(Number)
  const ui = /uiChanged=(true|false)/.exec(text)
  if (ui) out.uiChanged = ui[1] === 'true'
  return out
}

/** Safe, short label for a window/control name shown in bubbles/traces (never a typed value). */
export function safeTaskLabel(raw, max = 24) {
  let s = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim() : ''
  if (!s) return ''
  const cps = Array.from(s)
  if (cps.length > max) s = cps.slice(0, max - 1).join('') + '…'
  return s
}

/**
 * 内圈让位规则：官方 CUA 的钴蓝窗框正在亮，或者我们自己的目标/候选高亮正在显示时，
 * 阶段光环收成内圈，把屏幕最外沿留出来；其余时候走外圈。
 */
export function lookShouldCoexist(cuaActive, ownHighlightUntil, now = Date.now()) {
  return cuaActive === true || Number(ownHighlightUntil || 0) > now
}

/**
 * 统一的阶段控制器：一处维护当前阶段、同阶段节流、generation 与订阅者。
 * 光环/气泡/足迹都只读它的 transition 结果，不再各自算「现在是什么阶段」。
 * 无定时器、无资源句柄；dispose 后旧订阅者不再收到事件，迟到的旧事件也带不回新状态。
 */
export function createPhaseController({ throttleMs = 180, now = () => Date.now() } = {}) {
  let current = 'idle'
  let lastAt = -Infinity
  let generation = 0
  const subscribers = new Set()
  return {
    transition(phase) {
      const t = now()
      const changed = phase !== current
      if (!changed && t - lastAt < throttleMs) return null
      current = phase
      lastAt = t
      generation++
      const event = { phase, changed, generation, at: t }
      for (const fn of subscribers) { try { fn({ ...event }) } catch { } }
      return event
    },
    getState() { return { phase: current, at: lastAt, generation } },
    subscribe(fn) { if (typeof fn === 'function') subscribers.add(fn); return () => subscribers.delete(fn) },
    dispose() { subscribers.clear(); current = 'idle'; generation++; lastAt = -Infinity },
  }
}

/** One-line phase copy for the companion bubble. Deterministic, local, zero-token. */
export function phaseBubbleText(phase, args = {}, outcome = null) {
  const windowName = safeTaskLabel(args?.window, 18)
  const target = safeTaskLabel(args?.name || args?.automationId, 18)
  const where = windowName ? `「${windowName}」` : ''
  const what = target ? `「${target}」` : ''
  switch (phase) {
    case PHASE.SEEING: return windowName ? `我先看看${where}～` : '我先看看这个窗口～'
    case PHASE.ACTING: {
      if (args?.act === 'invoke') return target ? `我来点${what}` : '我来点这个按钮'
      if (args?.act === 'setvalue') return '我来填这个输入框'
      if (args?.act === 'click') return '我来点一下这里'
      if (args?.act === 'type') return '我来输入'
      if (args?.act === 'key') return '我按一下键'
      if (args?.act === 'scroll') return '我滚一下看看'
      if (args?.act === 'drag') return '我来拖动一下'
      return '我来操作一下'
    }
    case PHASE.WAITING: {
      if (outcome?.aborted) return '好呀，先听你的～'
      if (outcome?.ambiguous) return `有 ${outcome.targetCount ?? '几个'} 个匹配控件，你要我选哪个？`
      return args?.act === 'wait' ? '稍等一下，界面还在变' : '等你来选一下'
    }
    case PHASE.DONE: return outcome?.ok === false ? '这一步没成，我看看怎么回事' : '这步成了 ✓'
    case PHASE.ERROR: return '这一步没成，我看看怎么回事'
    default: return ''
  }
}

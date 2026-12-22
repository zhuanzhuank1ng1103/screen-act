// Generic progress guard adapted from Windows-Use agent/loop.py LoopGuard (MIT, Copyright CursorTouch).
// Detects repeated actions in a sliding window, retry-after-failure, UI stagnation, and UI-state cycles.
// Pure and bounded; wording/parameters changed for cua_run_code + UIA text. Does not depend on task routes.
import { createHash } from 'node:crypto'
export function normalizeGuardCode(code) {
  return String(code ?? '').replace(/\s+/g, ' ').replace(/\s*([()\[\]{},;:])\s*/g, '$1').trim()
}
function digest(text) { return createHash('sha256').update(String(text ?? '')).digest('hex').slice(0, 16) }
export function createProgressGuard(options = {}) {
  const warnAt = Math.max(2, Number(options.warnAt) || 3)
  const strongAt = Math.max(warnAt + 1, Number(options.strongAt) || 5)
  const hardAt = Math.max(strongAt + 1, Number(options.hardAt) || 8)
  const window = Math.max(hardAt, Number(options.window) || 15)
  const stagnantAt = Math.max(2, Number(options.stagnantAt) || 4)
  const maxSessions = Math.max(8, Number(options.maxSessions) || 128)
  const states = new Map()
  function get(sid) {
    let s = states.get(sid)
    if (!s) {
      if (states.size >= maxSessions) states.delete(states.keys().next().value)
      s = { last: '', consecutive: 0, history: [], lastKey: '', lastFailed: false, lastState: '', sameState: 0, visited: new Map(), stateWarn: '' }
      states.set(sid, s)
    }
    return s
  }
  return {
    observe(sessionId, code, opts = {}) {
      const sid = String(sessionId || 'default'); const s = get(sid); const fp = normalizeGuardCode(code)
      if (!fp) { s.last = ''; s.consecutive = 0; return { consecutive: 0, warning: '' } }
      if (fp === s.last) s.consecutive += 1; else { s.last = fp; s.consecutive = 1 }
      s.history.push(fp); if (s.history.length > window) s.history.shift()
      const counts = new Map(); for (const k of s.history) counts.set(k, (counts.get(k) || 0) + 1)
      const top = Math.max(...counts.values())
      const warnings = []
      if (top === warnAt) warnings.push(`同一操作程序在最近 ${window} 次 cua_run_code 中已出现 ${top} 次。请核对它是否真的带来进展，不要机械重复。`)
      else if (top === strongAt) warnings.push(`同一操作程序已重复 ${top} 次。若卡住，请换一种方法或换控件/窗口。`)
      else if (top === hardAt) warnings.push(`同一操作程序已重复 ${top} 次。不要再原样调用；请停止这条无效路径，报告具体错误或请求用户帮助。`)
      if (opts.ok === false) {
        if (s.lastKey === fp && s.lastFailed) warnings.push('同样的操作刚失败过，现在又原样重试。相同参数通常会得到相同失败：请改参数、换方法，或先读取错误。')
        s.lastFailed = true
      } else { s.lastFailed = false }
      s.lastKey = fp
      // State fingerprint from a UIA-like tree returned by cua_run_code.
      if (opts.stateText) {
        const st = digest(opts.stateText)
        const changed = st !== s.lastState
        if (changed) { s.lastState = st; s.sameState = 0 } else s.sameState += 1
        const count = (s.visited.get(st) || 0) + 1; s.visited.set(st, count)
        if (!changed) s.stateWarn = ''
        else if (count === 2) s.stateWarn = '你回到了已经访问过的界面状态，可能在两个状态之间来回切换。试试完全不同的做法。'
        else if (count >= 3) s.stateWarn = `你已经第 ${count} 次回到这个界面状态，可能卡在循环里。请停下来重新考虑策略或换一种方法。`
        else s.stateWarn = ''
        if (s.sameState === stagnantAt) warnings.push(`界面连续 ${stagnantAt} 次读取都没有变化。刚才的动作可能没有生效；若在等外部加载，请先确认等待/目标，再决定是否换动作。`)
        if (s.stateWarn) warnings.push(s.stateWarn)
      }
      return { consecutive: s.consecutive, sameState: s.sameState, warning: warnings.join('\n\n') }
    },
    snapshot(sessionId) { const s = states.get(String(sessionId || 'default')); return s ? { ...s, history: [...s.history], visited: Object.fromEntries(s.visited) } : null },
  }
}

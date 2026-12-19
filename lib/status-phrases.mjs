/**
 * P1 status phrases — pure, testable mapping from DSH session events to short bubble lines.
 *
 * It does not touch overlay state. The host still checks critical UI (approval / user
 * takeover / look feedback), sends `TOAST <phrase>`, and preserves the overlay priority
 * chain (manual status > toast > quiet notice > say > busy > hover).
 */
export const PHRASE_MIN_GAP_MS = 4500
export const PHRASE_SAME_KEY_MS = 18000
export const PHRASE_MAX_PER_TURN = 8
export const PHRASE_HIGH_PRIORITY = 30
export const PHRASE_HIGH_MIN_GAP_MS = 1200

/** Visible text only (not reasoning blocks). */
function visibleText(message) {
  const c = message?.content
  if (typeof c === 'string') return c.trim()
  if (!Array.isArray(c)) return ''
  return c.filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim()
}

function argsOf(event) {
  const a = event?.data?.arguments
  if (a && typeof a === 'object') return a
  if (typeof a === 'string') {
    try { return JSON.parse(a) } catch { return {} }
  }
  return {}
}

const TEST_CMD = /(?:^|[\s/\\])(?:npm(?:\.cmd)?\s+(?:run\s+)?test|node\s+--test|pnpm\s+test|yarn\s+test|pytest|vitest|playwright)\b/i

/**
 * Candidate = { key, text, priority, kind }. priority is only a number; >= 30 is "important".
 * Return null when no bubble should be considered for this event.
 */
export function statusPhraseForEvent(event) {
  if (!event || typeof event !== 'object') return null
  const type = String(event.type || '')
  if (type === 'turn/start') return { key: 'thinking', text: '我想想…', priority: 20, kind: 'thinking' }

  if (type === 'tool/call') {
    const name = String(event.data?.name || '').trim()
    if (!name) return null
    // These already have their own deliberate feedback paths; don't double-toast them.
    if (['screen_look', 'screen_hud', 'screen_act_check', 'screen_act_setup'].includes(name)) return null
    const a = argsOf(event)
    if (name === 'pwsh' || name === 'bash') {
      if (TEST_CMD.test(String(a.command || a.cmd || ''))) return { key: 'testing', text: '正在跑测试…', priority: 20, kind: 'task' }
      return { key: 'command', text: '跑个命令看看…', priority: 10, kind: 'task' }
    }
    if (name === 'create_goal' || name === 'update_goal') return { key: 'goal', text: '对一下目标…', priority: 15, kind: 'goal' }
    if (name === 'todo_write') return { key: 'plan-step', text: '理一下步骤…', priority: 10, kind: 'plan' }
    if (name === 'read_image' || name === 'inspect') return { key: 'vision', text: '看一眼图…', priority: 10, kind: 'task' }
    if (['grep', 'glob', 'read', 'web_search', 'web_fetch', 'web_search_deepseek'].includes(name)) return { key: 'lookup', text: '查一下线索…', priority: 10, kind: 'task' }
    if (['write', 'edit', 'apply_patch'].includes(name)) return { key: 'edit', text: '改一下文件…', priority: 10, kind: 'task' }
    if (name === 'cua_run_code') return { key: 'cua', text: '操作一下界面…', priority: 20, kind: 'task' }
    if (name === 'subagent' || name === 'subagent_fork' || name === 'workflow') return { key: 'subagent', text: '分工查一下…', priority: 10, kind: 'plan' }
    if (name === 'ask_user_question') return null
    return { key: 'tool:' + name, text: '用一下工具…', priority: 5, kind: 'task' }
  }

  if (type === 'tool/result') {
    if (event.data?.message?.isError === true) return { key: 'tool-error', text: '这一步没成，换个办法…', priority: 30, kind: 'error' }
    return null
  }

  if (type === 'assistant/message') {
    const text = visibleText(event.data?.message)
    if (!text) return null
    if (/(发现|找到原因|根因|定位到|突破口|弄清楚了)/.test(text)) return { key: 'finding', text: '有发现啦', priority: 30, kind: 'finding' }
    if (/(?:正在|在|先).{0,10}(?:测试|跑测试)|测试.{0,8}(一下|看看|中)/.test(text)) return { key: 'testing', text: '正在跑测试…', priority: 20, kind: 'task' }
    if (/(计划|步骤|下一步|接下来)/.test(text)) return { key: 'plan', text: '理一下下一步…', priority: 10, kind: 'plan' }
    if (/(目标|大方向)/.test(text)) return { key: 'goal', text: '对一下目标…', priority: 15, kind: 'goal' }
    return null
  }

  if (type === 'turn/end') {
    const kind = String(event.data?.reason?.kind || '')
    if (kind === 'completed') return { key: 'done', text: '搞定啦', priority: 30, kind: 'done' }
    if (kind === 'error') return { key: 'turn-error', text: '这一步没成', priority: 30, kind: 'error' }
    // 'aborted' is normally a user stop/takeover: the critical SAY/STATUS bubble owns that moment.
    return null
  }
  return null
}

/**
 * Rate-limit / dedupe accept decisions. `now` is injectable for deterministic tests.
 * Normal phrases need PHRASE_MIN_GAP_MS since the last accepted phrase; important ones
 * (priority >=30) only need PHRASE_HIGH_MIN_GAP_MS. Same key has a longer cooldown,
 * and each turn may emit at most PHRASE_MAX_PER_TURN phrases.
 */
export function createStatusPhraseGate(options = {}) {
  const minGapMs = Number.isFinite(options.minGapMs) ? options.minGapMs : PHRASE_MIN_GAP_MS
  const sameKeyGapMs = Number.isFinite(options.sameKeyGapMs) ? options.sameKeyGapMs : PHRASE_SAME_KEY_MS
  const maxPerTurn = Number.isFinite(options.maxPerTurn) ? options.maxPerTurn : PHRASE_MAX_PER_TURN
  const high = Number.isFinite(options.highPriority) ? options.highPriority : PHRASE_HIGH_PRIORITY
  const highMinGapMs = Number.isFinite(options.highMinGapMs) ? options.highMinGapMs : PHRASE_HIGH_MIN_GAP_MS
  let lastAt = -Infinity
  let lastKey = ''
  let lastText = ''
  let count = 0
  let turnKey = ''
  const byKey = new Map()

  return {
    startTurn(key = '') {
      const k = String(key || '')
      if (k === turnKey) return
      turnKey = k
      count = 0
      byKey.clear()
      lastAt = -Infinity
      lastKey = ''
      lastText = ''
    },
    consider(candidate, now = Date.now()) {
      if (!candidate || !candidate.text) return false
      const text = String(candidate.text).trim()
      if (!text) return false
      if (count >= maxPerTurn) return false
      const priority = Number(candidate.priority) || 0
      const gap = priority >= high ? highMinGapMs : minGapMs
      if (now - lastAt < gap) return false
      const key = String(candidate.key || text)
      if (now - (byKey.get(key) ?? -Infinity) < sameKeyGapMs) return false
      if (text === lastText && now - lastAt < sameKeyGapMs) return false
      count += 1
      lastAt = now
      lastKey = key
      lastText = text
      byKey.set(key, now)
      return true
    },
    snapshot() {
      return { turnKey, count, lastAt, lastKey, lastText, byKey: Object.fromEntries(byKey) }
    },
  }
}

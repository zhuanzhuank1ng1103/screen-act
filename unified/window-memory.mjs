// P5 常用窗口手感记忆：只在内存里记住上次成功操作过的控件签名，用于给重名候选加“上次用过”提示。
// 不自动代点、不持久化、不写磁盘；窗口/控件/type 不匹配就不会被标。
const memory = new Map()
const MAX_WINDOWS = 24

export function windowKey(window) {
  return String(window || '').trim().toLowerCase()
}

export function rememberSuccess(window, matched) {
  try {
    const key = windowKey(window)
    if (!key || !matched || typeof matched !== 'object') return false
    const sig = {
      type: String(matched.type || ''), name: String(matched.name || ''), aid: String(matched.aid || ''),
      at: Date.now(), count: 1,
    }
    const prev = memory.get(key)
    if (prev && prev.type === sig.type && prev.name === sig.name && prev.aid === sig.aid) prev.count++
    memory.set(key, sig)
    while (memory.size > MAX_WINDOWS) memory.delete(memory.keys().next().value)
    return true
  } catch { return false }
}

export function isRemembered(window, candidate) {
  try {
    const sig = memory.get(windowKey(window))
    if (!sig || !candidate || typeof candidate !== 'object') return false
    if (String(candidate.type || '') !== sig.type) return false
    if (sig.aid) return String(candidate.aid || '') === sig.aid
    return String(candidate.name || '') === sig.name
  } catch { return false }
}

export function windowMemorySnapshot() {
  try { return [...memory.entries()].map(([window, sig]) => ({ window, ...sig })) } catch { return [] }
}

export function resetWindowMemory() { memory.clear() }

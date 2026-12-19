/**
 * 显式全停 / 停止按钮的「本轮闩锁」纯状态机（T03；T03 v2 起 user-input 不再闩锁整轮）。
 *
 * 背景：用户按全停 / 停止按钮后，DSH 取消本轮可能有延迟，模型也可能已经排队下一个工具调用。
 * 闩锁记在「本轮」：置上之后，后续 cua_run_code 一律拒绝，直到用户发出新消息。
 * 用户只是动了鼠标键盘（不是显式全停）时，现在只中止当次 cua_run_code
 * （tools/execute 的 exec.signal），不再置整轮锁。
 *
 * 这个模块只放纯逻辑，不引用 DSH / overlay / sessionController，方便单测。
 */
export function createInterruptGate(options = {}) {
  const now = options.now ?? (() => Date.now())
  const latches = new Map()  // sessionId -> { sessionId, reason, at }
  const turns = new Map()    // sessionId -> { sessionId, turn, at }

  return {
    /**
     * @param {string} sessionId
     * @param {{type?:string, time?:number, data?:any}} event  DSH session/event
     */
    noteEvent(sessionId, event) {
      const sid = String(sessionId || '')
      if (!sid || !event) return
      const type = String(event.type || '')
      if (type === 'turn/start') {
        turns.set(sid, { sessionId: sid, turn: event.data?.turn ?? null, at: Number(event.time) || now() })
      } else if (type === 'turn/end') {
        turns.delete(sid)
      } else if (type === 'user/message' && event.data?.source?.kind === 'user') {
        latches.delete(sid)
      } else if (type === 'command/run' && event.data?.source?.kind === 'user') {
        latches.delete(sid)
      }
    },

    /** 该会话当前是否有一个进行中的 turn。 */
    activeTurn(sessionId) {
      const t = turns.get(String(sessionId || ''))
      return t ? { ...t } : null
    },

    /**
     * 置闩锁。已锁时返回原来的锁并标 fresh:false，调用方据此只提示/取消一次。
     * @returns {{sessionId:string,reason:string,at:number,fresh:boolean}|null}
     */
    latch(sessionId, reason = 'user-input') {
      const sid = String(sessionId || '')
      if (!sid) return null
      const hit = latches.get(sid)
      if (hit) return { ...hit, fresh: false }
      const rec = { sessionId: sid, reason: String(reason || 'user-input'), at: now() }
      latches.set(sid, rec)
      return { ...rec, fresh: true }
    },

    isLatched(sessionId) {
      return latches.has(String(sessionId || ''))
    },

    snapshot() {
      return {
        latches: [...latches.values()].map((v) => ({ ...v })),
        turns: [...turns.values()].map((v) => ({ ...v })),
      }
    },

    reset() { latches.clear(); turns.clear() },
  }
}

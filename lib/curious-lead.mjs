/**
 * 新消息的「先好奇，再思考」小状态机。
 *
 * DSH 的实际事件顺序是 turn/start 先到、user/message 几十毫秒后才到；
 * 0.67.0 为保护常驻 thinking 加了“已经 thinking 就不再发 curious”的条件，
 * 结果正常的 curious 永远轮不到。这里把顺序倒过来排：
 *
 *   第一条普通用户消息 → curious 2s → thinking（常驻到 turn/end）
 *
 * 同一轮只好奇一次；致谢/夸夸的消息不闪好奇（等正常结束用 grateful）。
 * 任何别的心情（turn/end、手动 mood 等）都会通过 cancelPending() 取消待切
 * 的 thinking，旧定时器不能在轮次结束后再把它翻回思考。
 */
export const CURIOUS_LEAD_MS = 2000

/**
 * @param {object} options
 * @param {(mood: string) => boolean | void} options.setMood  发送并显示一个心情
 * @param {number} [options.delayMs]                          好奇停留时长（测试可调小）
 * @param {typeof setTimeout} [options.setTimer]
 * @param {typeof clearTimeout} [options.clearTimer]
 */
export function createCuriousLead({ setMood, delayMs = CURIOUS_LEAD_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (typeof setMood !== 'function') throw new TypeError('createCuriousLead: setMood is required')
  let timer = null
  let active = false
  let used = false // 这一轮已经处理过第一条 user/message

  function cancelPending() {
    if (timer !== null) { clearTimer(timer); timer = null }
    active = false
  }

  function beginCurious() {
    cancelPending()
    if (setMood('curious') === false) return false
    active = true
    timer = setTimer(() => {
      timer = null
      if (!active) return
      active = false
      setMood('thinking')
    }, delayMs)
    return true
  }

  return {
    get active() { return active },
    get used() { return used },
    cancelPending,

    /** turn/start：还没有 user/message（或上一轮已结束）就正常进入 thinking；消息先到的乱序情况不抢跑。 */
    turnStart() {
      if (used) return false
      cancelPending()
      return setMood('thinking') !== false
    },

    /** turn/end（或取消/错误）：丢掉未到点的思考，并允许下一轮重新好奇。 */
    turnEnd() {
      cancelPending()
      used = false
    },

    /** user/message：一轮只考虑第一条；普通消息开始 2s 好奇，致谢/夸夸不闪好奇。 */
    userMessage({ thanks = false } = {}) {
      if (used) return false
      used = true
      if (thanks) return false
      return beginCurious()
    },

    /** push 状态发现“开始跑了”：若好奇还没演完，让定时器稍后切 thinking，不中途打断。 */
    ensureThinking() {
      if (active) return false
      return setMood('thinking') !== false
    },
  }
}

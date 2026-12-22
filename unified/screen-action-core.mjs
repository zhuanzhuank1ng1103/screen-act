// screen_action model-facing contract (isolated prototype; not registered in live).
// One tool name; engine selection (UIA semantic fast path vs orb visual fallback) stays inside the facade.
import { createActionFacade } from './facade.mjs'
import { fingerprint } from './uia-adapter.mjs'

export const CLEAN_ACTS = ['observe', 'invoke', 'setvalue', 'screenshot', 'click', 'type', 'key', 'scroll', 'drag', 'wait']

export const SCREEN_ACTION_DESCRIPTION = [
  '在桌面窗口执行一个动作；自动选路：优先 UIA 语义快路（不截图），UIA 不可用或需要像素定位时退回 orb 视觉引擎。',
  '先用 act:"observe" 读目标窗口的控件/文字；按钮用 act:"invoke"（给 window、type:"Button"、name），输入框用 act:"setvalue"（给 window、type:"Edit"、value）。',
  '视觉动作 click/type/key 使用 position [x,y]（0–1000 比例坐标，基于最近一次附带截图）；结果里的 engine / observationMode 告诉你用了哪个引擎以及结果是否已带新的观察。observationMode 为 "none" 表示已有足够确认信息，不要为同一件事重复观察。',
].join('')

export const SCREEN_ACTION_PARAMETERS = {
  type: 'object',
  properties: {
    act: { type: 'string', enum: CLEAN_ACTS, description: '动作：observe（读 UIA 控件/文字）、invoke（UIA 按钮类调用）、setvalue（UIA 写入输入框）、screenshot（视觉截图观察）、click、type、key、scroll、drag、wait（视觉兜底/等待）' },
    window: { type: 'string', description: '目标窗口标题片段（UIA 动作用；observe/invoke/setvalue 需要）' },
    type: { type: 'string', description: 'UIA 控件类型（ControlType），如 Button、Edit、Text。invoke 通常用 Button，setvalue 用 Edit' },
    name: { type: 'string', description: 'UIA 控件可访问名称（Control.Name），如 "WPF CONFIRM"' },
    automationId: { type: 'string', description: 'UIA AutomationId（若有，可精确定位）' },
    index: { type: 'integer', description: '多个候选控件中取第几个（从 0 起，默认 0）' },
    value: { type: 'string', description: 'setvalue 要写入的新值；或 type 动作要输入的文字' },
    position: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '视觉动作 click/type 的位置 [x,y]：最近一张附带截图上的 0–1000 比例坐标（不是像素）' },
    button: { type: 'string', enum: ['left', 'right'], description: 'click 用，默认 left' },
    count: { type: 'integer', enum: [1, 2], description: 'click 次数，默认 1；2 为双击' },
    replace: { type: 'boolean', description: 'type 动作：是否先全选替换（默认 false）' },
    submit: { type: 'boolean', description: 'type 动作：输入后是否按 Enter（默认 false）' },
    keys: { type: 'array', items: { type: 'string' }, description: 'key 动作：按键名数组，如 ["ctrl","c"] 或 ["enter"]' },
    key: { type: 'string', description: 'key 动作的简写，如 "enter" 或 "ctrl+c"' },
    direction: { type: 'string', enum: ['up', 'down'], description: 'scroll 动作的滚动方向' },
    scrollLevel: { type: 'integer', description: 'scroll 动作的滚动量：1（最小）到 10（最大）的整数' },
    startPosition: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'drag 起点 [x,y]：最近一张附带截图上的 0–1000 比例坐标' },
    endPosition: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'drag 终点 [x,y]：最近一张附带截图上的 0–1000 比例坐标' },
    ms: { type: 'number', description: 'wait 动作要等待的毫秒数（0–60000）；等待后返回一张新的前台窗口截图' },
    settle: { type: 'boolean', description: '可选（UIA invoke/setvalue）：动作后等 UIA 连续 2 次稳定再返回，最多等 1.5 秒；结果带 settle.stable。默认 false，不额外等待。' },
  },
  required: ['act'],
  additionalProperties: false,
}

export const ALLOWED_KEYS = ['act', 'window', 'type', 'name', 'automationId', 'index', 'value', 'position', 'button', 'count', 'replace', 'submit', 'keys', 'key', 'direction', 'scrollLevel', 'ms', 'startPosition', 'endPosition', 'settle']

function pick(input) {
  const out = {}
  if (!input || typeof input !== 'object') return out
  for (const k of ALLOWED_KEYS) if (input[k] !== undefined) out[k] = input[k]
  return out
}

export function featuresForAct(act) {
  if (act === 'invoke' || act === 'setvalue' || act === 'observe') return { uiaAvailable: true, actionableCount: 1 }
  return { visualOnly: true }
}

export function createScreenActionRunner({ uia, visual, log = null, forceVisual = false }) {
  const facade = createActionFacade({ uia, visual })
  return {
    facade,
    async run(input, opts = {}) {
      const started = Date.now()
      const action = pick(input)
      const act = action.act
      if (typeof act !== 'string' || !CLEAN_ACTS.includes(act)) {
        return { ok: false, act, error: 'bad-act', hint: 'act must be one of: ' + CLEAN_ACTS.join(', ') }
      }
      if ((act === 'invoke' || act === 'setvalue') && !action.window) {
        return { ok: false, act, error: 'window-required', hint: 'UIA 动作用 window（窗口标题片段）+ type/name 定位控件；也可先 act:"observe"。' }
      }
      if (opts.signal) action.__signal = opts.signal
      let features = featuresForAct(act)
      if (forceVisual) {
        // Diagnostic switch only: pretend UIA is unavailable, to exercise the real orb visual fallback.
        features = { visualOnly: true }
        if (action.act === 'observe') action.act = 'screenshot'
      }
      let r
      try {
        r = await facade.execute(action, features)
        // UIA observe produced no usable UIA structure -> fall back to a real screenshot observation.
        // (action.act: forceVisual turns observe into screenshot, which must not fall back again.)
        if (action.act === 'observe' && r.ok === true && r.hasUia !== true) {
          const v = await facade.execute({ act: 'screenshot' }, { visualOnly: true })
          r = { ...v, fallbackFrom: 'uia-observe', uiaError: r.error, uiaDetail: r.detail }
        }
      } catch (error) {
        if (opts.signal && opts.signal.aborted) {
          r = { ok: false, act, error: 'aborted', detail: String(opts.signal.reason?.message || error?.message || '用户打断或让路了，这一步没有完成').slice(0, 300) }
        } else {
          r = { ok: false, act, error: 'screen-action-exception', detail: String(error?.message ?? error).slice(0, 800) }
        }
      }
      // Abort from yield/new instruction is not a real failure: never grab an evidence screenshot for it.
      if (r && r.ok === false && (r.error === 'aborted' || (opts.signal && opts.signal.aborted))) {
        r.ok = false
        r.aborted = true
        r.error = 'aborted'
        if (!r.detail) r.detail = String(opts.signal?.reason?.message || '用户打断或让路了，这一步没有完成')
      }
      // P5 失败有证据：动作失败时顺带抓一张当前画面附在同一结果里（不额外调模型；仅本次结果有效）。
      if (r && r.ok === false && action.act !== 'screenshot' && r.error !== 'aborted') {
        try {
          const ev = await facade.execute({ act: 'screenshot' }, { visualOnly: true })
          if (ev?.ok === true && Array.isArray(ev.blocks) && ev.blocks.length) {
            r.evidenceBlocks = ev.blocks
            r.evidence = { kind: 'current-screenshot', at: Date.now() }
          }
        } catch { }
      }
      if (r && ['none', 'attached', 'screenshot'].includes(r.observationMode) && Array.isArray(r.elements)) {
        // Do not ship a redundant element list when the policy says no observation is needed.
        delete r.elements
      }
      if (r && typeof r === 'object') r.ms = Date.now() - started
      // P5 optional settle: only UIA actions that succeeded and explicitly asked for it.
      if (r && r.ok === true && action.settle === true && (action.act === 'invoke' || action.act === 'setvalue') && action.window && typeof uia?.observe === 'function') {
        const settleStart = Date.now()
        let stable = 0
        let stableCount = 0
        let lastSig = null
        let polls = 0
        try {
          while (Date.now() - settleStart < 1500) {
            const ob = await uia.observe({ window: action.window })
            polls++
            if (ob?.ok === true && Array.isArray(ob.elements)) {
              const sig = fingerprint(ob.elements)
              if (lastSig !== null && sig === lastSig) stableCount++
              else { stableCount = 0; lastSig = sig }
              if (stableCount >= 2) { stable = 1; break }
            }
            await new Promise((resolve) => setTimeout(resolve, 120))
          }
        } catch { }
        r.settle = { enabled: true, stable: stable === 1, waitedMs: Date.now() - settleStart, polls }
        if (!stable) r.settle.note = '1.5 秒内 UIA 仍在变；动作本身已完成，可按需再观察。'
      }
      // DSH tool output must be lossless JSON (no undefined holes).
      try { r = JSON.parse(JSON.stringify(r)) } catch { r = { ok: false, act, error: 'result-not-serializable', engine: r?.engine } }
      if (typeof log === 'function') {
        try {
          log({ ts: new Date().toISOString(), act: action.act, requestedAct: act, ok: r.ok === true, engine: r.engine, observationMode: r.observationMode, error: r.error, uiChanged: r.uiChanged, count: r.count, ms: r.ms, window: action.window })
        } catch {}
      }
      return r
    },
  }
}

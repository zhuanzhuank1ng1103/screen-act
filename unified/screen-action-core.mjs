// screen_action model-facing contract (used by the screen-act unified preset).
// One tool name; engine selection (UIA semantic fast path vs orb visual fallback) stays inside the facade.
import { createActionFacade } from './facade.mjs'
import { fingerprint } from './uia-adapter.mjs'
import { runScriptAction, waitForExpect, describeExpect } from './script-runner.mjs'
import { clickTextAction, readScreenText } from './semantic-actions.mjs'

export const CLEAN_ACTS = ['observe', 'invoke', 'setvalue', 'screenshot', 'click', 'type', 'key', 'scroll', 'drag', 'wait', 'windows', 'activate', 'openUrl', 'clickText', 'script', 'plan']

export const SCREEN_ACTION_DESCRIPTION = [
  '在桌面窗口执行一个动作；自动选路：优先 UIA 语义快路（不截图），UIA 不可用或需要像素定位时退回 orb 视觉引擎。',
  '先用 act:"observe" 读目标窗口的控件/文字；按钮用 act:"invoke"（给 window、type:"Button"、name），输入框用 act:"setvalue"（给 window、type:"Edit"、value）。observe 的可操作控件带 u0… ref：invoke{ref:"u0"} / setvalue{ref:"u0", value:"..."} 即可（不用抄 type/name；ref 用一次就失效）。observe 读到空壳控件（0 个可操作、只有一两个 Pane）时会自动退成 screenshot+OCR。',
  '要读屏上的字、或想用 act:"clickText" 按文字点击，先 act:"screenshot"：它会带回截图 + 本地 OCR 的文字列表（含坐标，每行前面有 ref id 如 t0）。click/type 可直接给 ref（如 {act:"click", ref:"t0"} / {act:"type", ref:"t0", value:"..."}），不必抄坐标；ref 只用一次，用后失效，画面变了要重新 screenshot。',
  '后台窗口 / 托盘窗口要列出来或切换时，别用 pwsh 的 Win32：用 act:"windows" 列窗口（含最小化/隐藏的），再用 act:"activate" 给 windowId（推荐）或 window 标题片段；同名窗口用 windows 返回的 id 选。',
  '视觉动作 click/type/key 使用 position [x,y]（0–1000 比例坐标，基于最近一次附带截图）；结果里的 engine / observationMode 告诉你用了哪个引擎以及结果是否已带新的观察。observationMode 为 "none" 表示已有足够确认信息，不要为同一件事重复观察。',
  '动作后可带 expect：{anyText:["..."], allText:["..."], windowTitle:"...", timeoutMs:3000}。工具会在同一次调用里等条件成立再返回（UIA 文本优先，其次 OCR）；成功 expect.ok=true，超时 expect.ok=false（动作本身已执行）。点完/输完要等画面变化就用它，不要先动作再单独 wait。',
  '做到用户要求后，用已有的 expect / screenshot 证据简短中文总结即可；不需要再做额外验收或填写合同。',
  '确定、不需要分支的多步流程用 act:"script"：steps:[{do:{act:"click",...}, expect:{anyText:["..."], timeoutMs:3000}}] 一次调用执行（最多 8 步；中间只回文字，最后一张截图；任何一步失败/超时立即停）。复杂任务可用 act:"plan" 写 {goal, steps:[{title,status}]} 的进度黑板。',
  '动作后画面连续没变化时，工具会提示“可能没生效、换个做法”，不要原样重复同一个动作；另设很高的应急上限（120 次 / 60 图），收到上限提示必须停止并说明卡在哪里。',
].join('')

export const SCREEN_ACTION_PARAMETERS = {
  type: 'object',
  properties: {
    act: { type: 'string', enum: CLEAN_ACTS, description: '动作：observe（读 UIA 控件/文字）、invoke（UIA 按钮类调用）、setvalue（UIA 写入输入框）、screenshot（视觉截图观察）、click、type、key、scroll、drag、wait（视觉兜底/等待）、windows（列顶层窗口）、activate（恢复并激活窗口）、openUrl（用系统默认浏览器打开 http(s) URL）、clickText（按屏幕文字 OCR 定位并点击，给 value 则在该位置输入）、script（一次调用按步骤连续执行一个通用小剧本，带 expect 条件等待）、plan（设置/更新任务黑板与进度）' },
    window: { type: 'string', description: '目标窗口标题片段（UIA 动作用；observe/invoke/setvalue 需要）；activate 也接受它' },
    windowId: { type: 'string', description: 'act:"windows" 返回的窗口 id（形如 0x1A2B）；activate 推荐传它，同名窗口不会混淆' },
    url: { type: 'string', description: 'act:"openUrl" 的 http(s) URL；交系统默认浏览器打开（比 pwsh 直接启动浏览器可靠）。' },
    text: { type: 'string', description: 'act:"clickText" 要定位的文字（OCR 含即可，忽略空白）；若同时给 value，则在定位到的位置输入 value。' },
    ref: { type: 'string', description: 'screenshot 结果里 OCR 行前面的 ref id（如 t0）。click/type 用它代替 position；一次快照只能用一次，之后自动失效。' },
    plan: { type: 'object', description: 'act:"plan" 的进度黑板：{goal:"总目标", steps:[{title:"子目标",status:"pending|doing|done|failed"}]}；每次传完整的步骤表来更新，空调用可读回当前黑板。' },
    steps: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'object' }, description: 'act:"script" 的步骤。每步 {do:{act:"click",window:"...",position:[x,y]}, expect:{anyText:["..."],timeoutMs:3000}}；expect 可等 windowTitle / anyText（任一个）/ allText（全部）出现。step 也可直接写成带 expect 的动作对象；step 可加 retry:0–3（仅用于可重复动作，重试会重新执行 do 并再等 expect）。失败立即停，后续不执行。' },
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
    expect: { type: 'object', description: '可选（click/type/key/clickText/scroll/drag/wait 等动作后）：同一次调用里等条件成立再返回。{windowTitle:"标题片段", anyText:["任一个屏幕文字"], allText:["全部文字"], timeoutMs:3000}。UIA 文本优先、其次本地 OCR；成功 expect.ok=true，超时 expect.ok=false（动作本身已执行）。' },
  },
  required: ['act'],
  additionalProperties: false,
}

export const ALLOWED_KEYS = ['act', 'window', 'windowId', 'url', 'text', 'steps', 'plan', 'type', 'name', 'automationId', 'index', 'value', 'position', 'ref', 'button', 'count', 'replace', 'submit', 'keys', 'key', 'direction', 'scrollLevel', 'ms', 'startPosition', 'endPosition', 'settle', 'expect']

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

// S1 receipt: an action is not "done" just because it was dispatched.
//   delivered_verified   = there is evidence the intended state was reached (expect passed; UIA readback changed)
//   delivered_unverified = dispatched, but no evidence (no expect / expect timeout / can't tell)
//   not_delivered        = rejected, errored, or aborted
export const OUTCOME_ACTS = new Set(['click', 'type', 'key', 'scroll', 'drag', 'clickText', 'invoke', 'setvalue', 'activate', 'openUrl', 'script'])
export function computeOutcome(act, r) {
  if (!r || r.ok !== true) return 'not_delivered'
  if (r.expect && typeof r.expect === 'object' && Array.isArray(r.steps) === false) {
    return r.expect.ok === true ? 'delivered_verified' : 'delivered_unverified'
  }
  if (act === 'script') {
    const steps = Array.isArray(r.steps) ? r.steps : []
    return steps.length > 0 && steps.every((s) => s && s.expect && s.expect.ok === true) ? 'delivered_verified' : 'delivered_unverified'
  }
  if (act === 'setvalue' || act === 'invoke') {
    // UIA readback: uiChanged=true is direct evidence that the tree/value moved.
    return r.uiChanged === true ? 'delivered_verified' : 'delivered_unverified'
  }
  return 'delivered_unverified'
}

export function createScreenActionRunner({ uia, visual, windowOps = null, log = null, forceVisual = false }) {
  const facade = createActionFacade({ uia, visual })
  // S2: refs from the last successful screenshot observation. One-shot: any other action invalidates them.
  let refs = null
  // S2 input check: image signature of the previous result, to spot a `type` that changed nothing.
  let prevImageSig = ''
  // Hand steadiness: a type right after a click inherits that click's point instead of asking for position again.
  let lastClickPoint = null
  let lastFinishedAct = ''
  async function run(input, opts = {}) {
      const started = Date.now()
      const inputKeys = input && typeof input === 'object' ? Object.keys(input) : []
      const ignoredLegacy = new Set(['engine', 'uiaAvailable'])
      const unknownKeys = inputKeys.filter((k) => !ALLOWED_KEYS.includes(k) && !ignoredLegacy.has(k))
      const action = pick(input)
      const act = action.act
      if (unknownKeys.length) {
        return { ok: false, act, error: 'unsupported-argument', outcome: 'not_delivered', detail: 'unsupported: ' + unknownKeys.join(', '), hint: 'screen_action 不接受这些参数：' + unknownKeys.join(', ') + '。这次没有执行；请改用受支持的字段（可用：' + ALLOWED_KEYS.join(', ') + '），不要重复同一个无效写法。' + (unknownKeys.includes('useSystemInput') ? ' 视觉 click/type 本身已走系统输入，没有 useSystemInput 这个开关。' : '') }
      }
      if (typeof act !== 'string' || !CLEAN_ACTS.includes(act)) {
        return { ok: false, act, error: 'bad-act', outcome: 'not_delivered', hint: 'act must be one of: ' + CLEAN_ACTS.join(', ') }
      }
      if (action.ref !== undefined && action.ref !== '') {
        const hit = refs && refs[String(action.ref)]
        if (!hit) {
          return { ok: false, act, error: 'stale-ref', outcome: 'not_delivered', hint: 'ref 已失效或不存在（用过一次/画面变了）。先 act:"screenshot" 或 observe 重新看，拿新的 ref（t0… / u0…）再操作。' }
        }
        if (hit.kind === 'uia') {
          if (act !== 'invoke' && act !== 'setvalue') {
            return { ok: false, act, error: 'ref-not-supported', outcome: 'not_delivered', hint: 'UIA 的 u0… ref 只用于 invoke / setvalue（按钮、输入框）。视觉点击请用 screenshot 的 t0… ref 或 clickText。' }
          }
          action.window = action.window || hit.window
          action.type = action.type || hit.type
          action.name = action.name || hit.name
          action.automationId = action.automationId || hit.aid
          if (hit.index !== undefined && action.index === undefined) action.index = hit.index
        } else if (act === 'click' || act === 'type') {
          action.position = [hit.x, hit.y]
        } else {
          return { ok: false, act, error: 'ref-not-supported', outcome: 'not_delivered', hint: 't0… ref 目前只支持 click / type；其它动作用文字（clickText）或坐标。' }
        }
      }
      const inheritedClickPosition = act === 'type' && action.position === undefined && lastFinishedAct === 'click' && Array.isArray(lastClickPoint) && lastClickPoint.length === 2
      if (inheritedClickPosition) action.position = lastClickPoint.slice(0, 2)
      if ((act === 'observe' || act === 'invoke' || act === 'setvalue') && !action.window && action.windowId) {
        try {
          const wl = windowOps ? await windowOps.list(opts.signal) : null
          const w = (wl?.windows || []).find((x) => String(x.id).toLowerCase() === String(action.windowId).toLowerCase())
          if (w && w.title) action.window = w.title
          else {
            return { ok: false, act, error: 'window-id-not-found', outcome: 'not_delivered', hint: 'windowId 没找到或这个窗口没有标题；先用 act:"windows" 看窗口列表。' }
          }
        } catch { /* fall through to the regular window-required error */ }
      }
      if ((act === 'invoke' || act === 'setvalue') && !action.window) {
        return { ok: false, act, error: 'window-required', outcome: 'not_delivered', hint: 'UIA 动作用 window（窗口标题片段）+ type/name 定位控件；也可先 act:"observe"。' }
      }
      if (act === 'activate' && !action.window && !action.windowId) {
        return { ok: false, act, error: 'window-required', outcome: 'not_delivered', hint: 'activate 需要 window（标题片段）或 windowId；可先 act:"windows" 看窗口列表。' }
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
        if (act === 'clickText') {
          r = await clickTextAction(action, { visual, signal: opts.signal })
        } else if (act === 'openUrl') {
          r = windowOps ? await windowOps.openUrl(action, opts.signal) : { ok: false, act: 'openUrl', error: 'window-ops-unavailable' }
          if (r && r.ok === true) { r.engine = 'window'; r.observationMode = 'none' }
        } else if (act === 'script') {
          r = await runScriptAction({ action, runStep: (inner, o = {}) => run(inner, { ...opts, ...o }), uia, windowOps, signal: opts.signal })
          if (r && r.ok === true) r.engine = 'script'
        } else if (act === 'windows' || act === 'activate') {
          if (!windowOps) {
            r = { ok: false, act, error: 'window-ops-unavailable', hint: '窗口列表/激活模块未加载。' }
          } else {
            r = act === 'windows' ? await windowOps.list(opts.signal) : await windowOps.activate(action, opts.signal)
            if (r && r.ok === true) {
              r.engine = 'window'
              r.observationMode = 'none'
              if (act === 'activate' && r.foreground !== true) {
                r.hint = '窗口已显示但 Windows 没把它切到前台；请用 act:"windows" 核对 foreground，不要改用 pwsh SetForegroundWindow。'
              }
            }
          }
        } else {
          r = await facade.execute(action, features)
        }
        // UIA observe produced no usable UIA structure -> fall back to a real screenshot observation.
        // "Useful" means there is something actionable, or enough readable text to be worth keeping.
        // A single empty Pane (e.g. QQ) is NOT useful; otherwise the model wastes a turn asking for a screenshot.
        const uiaUseful = r.hasUia === true && (Number(r.actionableCount) > 0 || Number(r.count) > 2)
        if (action.act === 'observe' && r.ok === true && !uiaUseful) {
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
      // 0.71 P1: inline expect. One tool call = act + wait-for-condition, reusing script-runner's poller.
      // (Replaces the old typeVerify OCR check: no hidden full-screen OCR after every action.)
      if (r && r.ok === true && action.expect && typeof action.expect === 'object' && act !== 'script') {
        try {
          const what = describeExpect(action.expect)
          const ev = await waitForExpect(action.expect, action, { uia, windowOps, signal: opts.signal })
          r.expect = { ok: ev.ok === true, what, ms: Number.isFinite(Number(ev.ms)) ? Math.round(Number(ev.ms)) : null }
          if (ev.ok === true) {
            if (ev.source) r.expect.source = ev.source
          } else {
            if (ev.timeout === true) r.expect.timeout = true
            if (ev.error) r.expect.error = String(ev.error)
            if (ev.observed) r.expect.observed = String(ev.observed).slice(0, 300)
            if (ev.error === 'aborted' || opts.signal?.aborted) {
              r.ok = false
              r.aborted = true
              r.error = 'aborted'
              if (!r.detail) r.detail = String(opts.signal?.reason?.message || '用户打断或让路了，这一步没有完成')
            }
          }
        } catch (error) {
          r.expect = { ok: false, what: '', error: 'expect-error', observed: String(error?.message ?? error).slice(0, 300) }
        }
      }
      // P1: explicit screenshot observations also return local OCR text+coordinates, so the model can
      // use clickText by text instead of guessing 0–1000 coordinates. Only on screenshot (not after
      // every action) — the per-action OCR tax was removed above.
      if (r && r.ok === true && r.act === 'screenshot' && !r.screenText) {
        try {
          // IMPORTANT: the orb screenshot is the FOREGROUND window. OCR the foreground too (empty title).
          // Passing a title fragment here is dangerous: e.g. "QQ" also matches a DSH window whose session
          // title contains "QQ" (and that window is bigger), so OCR would describe the wrong screen.
          const st = await readScreenText('')
          if (st && st.ok) {
            const lines = (Array.isArray(st.lines) ? st.lines : [])
              .filter((l) => l && String(l.text || '').trim())
              .slice(0, 80)
              .map((l) => ({ text: String(l.text || '').trim(), x: Math.round(Number(l.x) || 0), y: Math.round(Number(l.y) || 0) }))
            r.screenText = { count: lines.length, width: st.width || 0, height: st.height || 0, lines }
            if (lines.length === 0) {
              r.note = (r.note ? r.note + ' ' : '') + '⚠ 这张截图没有 OCR 出任何文字——可能是空白窗口（刚恢复还没重绘）、加载中或纯图片页。如果图也是空白：不要反复点击、不要用 pwsh 杀进程/重启应用；等 1–2 秒再看一次，仍空白就告诉用户。'
            }
          } else {
            r.screenText = { count: 0, lines: [], error: String(st?.error || 'ocr-failed') }
          }
        } catch {
          r.screenText = { count: 0, lines: [], error: 'ocr-failed' }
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
      if (r && typeof r === 'object' && OUTCOME_ACTS.has(act)) {
        r.outcome = computeOutcome(act, r)
      }
      const shotSig = (() => {
        if (!r || typeof r !== 'object' || r.ok !== true) return ''
        const arr = [...(Array.isArray(r.blocks) ? r.blocks : []), ...(Array.isArray(r.evidenceBlocks) ? r.evidenceBlocks : [])]
        const im = arr.find((b) => String(b?.type || '').toLowerCase().includes('image'))
        return im ? String(im?.attachment?.attachmentId || im?.attachment?.id || im?.attachment?.url || '') : ''
      })()
      if (act === 'type' && r && r.ok === true && shotSig && prevImageSig && shotSig === prevImageSig) {
        r.note = (r.note ? r.note + ' ' : '') + '⚠ 输入后画面和上一次完全相同——可能没进输入框。先重新 screenshot 看输入框在哪/焦点，再点框内部 type；或用 clickText{text,value} 直接在该处输入。不要先怀疑权限或连查进程。'
      }
      if (shotSig) prevImageSig = shotSig
      if (r && r.act === 'screenshot' && r.ok === true && r.screenText && Array.isArray(r.screenText.lines)) {
        const map = {}
        const W = Number(r.screenText.width) || 0
        const H = Number(r.screenText.height) || 0
        r.screenText.lines.forEach((l, i) => {
          const px = Number(l.x) || 0
          const py = Number(l.y) || 0
          map['t' + i] = {
            kind: 'ocr',
            text: String(l.text || ''),
            // refs are used as visual action `position` → must be 0–1000 normalized, not screenshot pixels.
            x: W > 0 ? Math.max(0, Math.min(1000, Math.round(px / W * 1000))) : px,
            y: H > 0 ? Math.max(0, Math.min(1000, Math.round(py / H * 1000))) : py,
          }
        })
        refs = map
      } else if (r && r.act === 'observe' && r.ok === true && Array.isArray(r.elements)) {
        // S2: actionable UIA controls get u0… refs → invoke/setvalue {ref:"u0"} without copying type/name.
        const map = {}
        const counts = new Map()
        let n = 0
        for (const e of r.elements) {
          if (!e || !(e.invokable === true || e.settable === true)) continue
          const k = 'u' + (n++)
          e.ref = k
          const key = [e.type || '', e.name || '', e.aid || ''].join('|')
          const idx = counts.get(key) || 0
          counts.set(key, idx + 1)
          map[k] = { kind: 'uia', type: e.type || '', name: e.name || '', aid: e.aid || '', window: r.window || '', index: idx }
        }
        refs = map
      } else {
        refs = null
      }
      if (inheritedClickPosition && r && r.ok === true) r.inheritedPosition = true
      if (r && typeof r === 'object') {
        if (act === 'click') {
          const p = Array.isArray(action.position) ? action.position : null
          if (r.ok === true && p && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) {
            lastClickPoint = [Number(p[0]), Number(p[1])]
            lastFinishedAct = 'click'
          } else {
            lastClickPoint = null
            lastFinishedAct = 'click'
          }
        } else lastFinishedAct = act
      }
      // DSH tool output must be lossless JSON (no undefined holes).
      try { r = JSON.parse(JSON.stringify(r)) } catch { r = { ok: false, act, error: 'result-not-serializable', engine: r?.engine } }
      if (typeof log === 'function') {
        try {
          log({ ts: new Date().toISOString(), act: action.act, requestedAct: act, ok: r.ok === true, engine: r.engine, observationMode: r.observationMode, error: r.error, uiChanged: r.uiChanged, count: r.count, ms: r.ms, window: action.window })
        } catch {}
      }
      return r
  }
  return { facade, run }
}

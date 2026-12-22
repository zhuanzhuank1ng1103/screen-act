// @local/screen-act-actions — isolated DSH preset plugin exposing ONE screen_action tool.
// Multi-engine action layer prototype: UIA semantic fast path first; orb-derived visual fallback on demand.
// NOT part of the live desktop profile. Official DSH/CUA are untouched.
import { appendFileSync } from 'node:fs'
import { createUiaAdapter } from './uia-adapter.mjs'
import { createOrbVisualAdapter } from './orb-visual-adapter.mjs'
import { createScreenActionRunner, SCREEN_ACTION_DESCRIPTION, SCREEN_ACTION_PARAMETERS } from './screen-action-core.mjs'
import { rememberSuccess, isRemembered, windowMemorySnapshot } from './window-memory.mjs'
import { annotateFailureScreenshot } from './failure-evidence.mjs'

export const name = 'screen-act-actions'
export const inject = ['tools', 'systemPrompt', 'attachments']

const GUIDANCE = [
  '【screen_action 工作法】桌面动作优先用 screen_action：先 act:"observe" 读目标窗口（window 为窗口标题片段）；',
  '按钮类用 act:"invoke"（type:"Button", name:"..."），输入框用 act:"setvalue"（type:"Edit", value:"..."）。',
  '这些走 UIA 语义快路、通常不截图，动作结果已带足够确认，不要每个动作后再额外观察。',
  'UIA invoke/setvalue 返回 ok 就是系统已接受并执行了该调用；uiChanged=false 只表示可访问树字段前后相同，不等于失败，不要因此反复点击或改用视觉重做。',
  '需要像素定位时才用 screenshot（看前台窗口）或 click/type/key（click/type 必须给 position，为最近截图上 0–1000 比例坐标）；',
  '视觉动作还包括 scroll（position+direction up/down+scrollLevel 1–10）与 wait（ms，等待后返回新截图）。',
  '若工具列表里还出现继承来的 cua_run_code/screen_look 等旧工具：本模式不使用它们（调用会被拒绝），请忽略并直接用 screen_action。',
  '视觉观察附带的截图是普通图片附件，可直接用 read_image 查看；需要放大局部时先看整体再读裁剪图，不要用 pwsh 逐像素重建字形。',
  '结果上的 engine 说明实际引擎，observationMode="none" 表示无需再观察，"attached"/"screenshot" 表示新截图已附在同一结果里。',
].join('')

// Experimental steering for the additive live-like home (official CUA + live screen-act still mounted).
// A/B-tested isolated preset does NOT use this; keep it config-gated so those configs are unchanged.
const ADDITIVE_GUIDANCE = [
  '【本会话桌面 UI 操作一律先用 screen_action】它是独立的 screen-act 工具，不是 cua 工具，因此使用它不需要事先读取 computer-use skill；不要调用 skill。',
  '凡是需要看窗口、点按钮、填输入框、读窗口文字的桌面任务：第一件事就是调用 screen_action({act:"observe", window:"窗口标题片段"})，不要先调 cua_run_code、screen_look、skill。',
  '接着用 screen_action：按钮 act:"invoke"（type:"Button", name:"..."），输入框 act:"setvalue"（type:"Edit", value:"..."）；UIA 读不到文字的窗口会自动退回真实截图。',
  '只有 screen_action 明确返回错误、提示该窗口/控件不适用，或需要它没有的交互（如滚动/拖拽）时，才考虑 cua_run_code。不要读 skill 预做准备。',
].join('')

function elementLine(e) {
  const flags = []
  if (e.invokable === true) flags.push('可调用')
  if (e.settable === true) flags.push('可写')
  if (e.enabled === false) flags.push('不可用')
  let s = `[${e.type}] `
  if (e.name) s += `"${e.name}"`
  else s += '(无名称)'
  if (e.aid) s += ` aid=${e.aid}`
  if (e.value !== undefined && e.value !== null && e.value !== '') s += ` 值=${JSON.stringify(String(e.value))}`
  else if (e.settable === true) s += ' 值=""'
  if (flags.length) s += ` [${flags.join(',')}]`
  return s
}

function elementsText(value) {
  const list = Array.isArray(value.elements) ? value.elements : []
  if (!list.length) return '（没有可读控件）'
  return list.map((e) => elementLine(e)).join('\n')
}

function describeMatched(m) {
  if (!m || typeof m !== 'object') return ''
  let s = `[${m.type}] `
  s += m.name ? `"${m.name}"` : '(无名称)'
  if (m.aid) s += ` aid=${m.aid}`
  return s
}

function failureText(value) {
  const lines = [`screen_action 失败 · act=${value.act ?? '?'} · error=${value.error ?? 'unknown'}`]
  const err = value.error
  if (err === 'window-not-found') {
    lines.push(`找不到标题包含 ${JSON.stringify(value.window ?? '')} 的窗口。`)
    const ws = Array.isArray(value.windows) ? value.windows : []
    if (ws.length) lines.push('当前顶层窗口：' + ws.slice(0, 12).map((w) => JSON.stringify(w)).join(' / '))
    lines.push('请用准确的 window 片段重试；若窗口不暴露 UIA，可用 act:"screenshot" 看前台窗口。')
  } else if (err === 'element-not-found') {
    lines.push(`窗口 "${value.window ?? ''}" 里没有匹配的控件（type/name/automationId/index）。`)
    if (Array.isArray(value.types) && value.types.length) lines.push('该窗口可见控件类型：' + value.types.join(', '))
    lines.push('请先 act:"observe" 查看控件列表，再用准确的 type/name 重试。')
  } else if (err === 'ambiguous') {
    const candidates = Array.isArray(value.candidates) ? value.candidates : []
    lines.push(`窗口 "${value.window ?? ''}" 里有 ${value.targetCount ?? candidates.length} 个匹配控件；本次没有执行任何动作。`)
    candidates.slice(0, 8).forEach((c, i) => lines.push(`  [${i}] [${c.type}] ${c.name ? JSON.stringify(String(c.name)) : '(无名称)'}${c.aid ? ' aid=' + c.aid : ''}${isRemembered(value.window, c) ? ' ← 上次用过' : ''}`))
    lines.push('请用 index（从 0 起）选一个，或补充 type/name/automationId 缩小范围后再试。')
    const rects = candidates.slice(0, 8).map((c) => [c.x, c.y, c.w, c.h].join(',')).join(';')
    if (rects) lines.push('[candidateRects=' + rects + ']')
  } else if (err === 'aborted') {
    lines.push('这一步被用户打断了（用户动了键鼠，或者发来了新的指示），没有执行完。')
    lines.push('请先看用户的新消息，按用户最新的指示来，不要重复刚才的动作。')
  } else if (err === 'index-out-of-range') {
    lines.push(`index 超出范围：匹配到 ${value.targetCount ?? '?'} 个候选（从 0 起）。`)
  } else if (err === 'pattern-failed') {
    lines.push('找到了控件，但它不支持该 UIA 模式：' + String(value.detail ?? ''))
  } else if (err === 'position-required' || err === 'position-invalid') {
    lines.push('click/type 需要 position:[x,y]（0–1000 比例坐标，基于最近一张附带截图）；先看 screenshot 或上一步结果里的截图。')
  } else if (err === 'bad-act' || err === 'window-required') {
    lines.push(String(value.hint ?? ''))
  }
  if (value.detail && err !== 'pattern-failed') lines.push('详情：' + String(value.detail).slice(0, 500))
  if (value.hint && err !== 'bad-act' && err !== 'window-required') lines.push(String(value.hint))
  return lines.join('\n')
}

export function renderScreenBlocks(value) {
  if (!value || typeof value !== 'object') return [{ type: 'text', text: String(value) }]
  const settleTag = value.settle ? ` settle=${value.settle.stable ? 'stable' : 'unsettled'}` : ''
  const footer = `\n[engine=${value.engine ?? '?'} observationMode=${value.observationMode ?? '?'}${settleTag}]`
  if (value.ok === false) {
    const evLine = value.evidence ? '\nEVIDENCE：后面的附图是失败时的当前画面，用来一起找原因。' : ''
    return [{ type: 'text', text: failureText(value) + footer + evLine }, ...(Array.isArray(value.evidenceBlocks) ? value.evidenceBlocks : [])]
  }

  const act = value.act
  const intro = []

  if (act === 'observe') {
    intro.push(`UIA 观察 · 窗口 "${value.window ?? ''}" · ${value.count ?? 0} 个控件（${value.actionableCount ?? 0} 个可操作）`)
    intro.push(elementsText(value))
    return [{ type: 'text', text: intro.join('\n') + footer }]
  }

  if (act === 'invoke' || act === 'setvalue') {
    const matched = describeMatched(value.matched)
    const via = value.via || (act === 'setvalue' ? 'ValuePattern' : 'InvokePattern')
    const viaText = via === 'ValuePattern' ? 'ValuePattern.SetValue'
      : via === 'WM_SETTEXT' ? 'Win32 WM_SETTEXT（语义消息写入该控件 HWND）'
        : via === 'InvokePattern' ? 'InvokePattern.Invoke()'
          : via === 'BM_CLICK' ? 'Win32 BM_CLICK（语义消息按下该按钮 HWND）'
            : String(via)
    if (act === 'setvalue') {
      intro.push(`已执行 UIA setvalue → ${matched}，写入 ${JSON.stringify(String(value.requestedValue ?? ''))}；${viaText} 调用成功（无异常），uiChanged=${value.uiChanged === true}。`)
      if (value.uiChanged === true) intro.push('写入已反映在 UIA 值里，无需额外观察。')
    } else {
      intro.push(`已执行 UIA invoke → ${matched}；${viaText} 调用成功（无异常），uiChanged=${value.uiChanged === true}。`)
    }
    if (value.uiChanged === false) intro.push('注意：uiChanged=false 只表示可访问树字段前后相同；调用本身已成功返回，不是动作失败，不要因此重复点击或改用视觉重做。')
    if (Array.isArray(value.changes) && value.changes.length) {
      intro.push('状态差分（只列发生变化的字段）：')
      for (const c of value.changes.slice(0, 10)) {
        const who = `[${c.type ?? '控件'}] ${c.name ? JSON.stringify(String(c.name)) : '(无名称)'}${c.aid ? ' aid=' + c.aid : ''}`
        if (c.field === 'value') intro.push(`  ${who} 值：${JSON.stringify(c.from ?? '')} → ${JSON.stringify(c.to ?? '')}`)
        else if (c.field === 'enabled') intro.push(`  ${who} 可用：${c.from} → ${c.to}`)
      }
    }
    if (value.observationMode !== 'none' && Array.isArray(value.elements)) {
      intro.push(`窗口 "${value.window ?? ''}" 当前 UIA 状态（${value.count ?? value.elements.length} 个控件）：`)
      intro.push(elementsText(value))
    }
    const m = value.matched
    const hit = m && [m.x, m.y, m.w, m.h].every((n) => Number.isFinite(Number(n))) ? `\n[hit=${Number(m.x)},${Number(m.y)},${Number(m.w)},${Number(m.h)}]` : ''
    return [{ type: 'text', text: intro.join('\n') + footer + hit }]
  }

  if (act === 'screenshot') {
    if (value.fallbackFrom === 'uia-observe') intro.push('该窗口没有读出可用的 UIA 控件/文字，已退回视觉观察：前台窗口截图如下。')
    else intro.push('前台窗口截图（视觉观察）如下。')
    intro.push('坐标可用 click/type 的 position=[x,y]（0–1000 比例）或 act:"type" 直接在该位置输入。')
    return [{ type: 'text', text: intro.join('\n') + footer }, ...(Array.isArray(value.blocks) ? value.blocks : [])]
  }

  if (act === 'click' || act === 'type' || act === 'key' || act === 'scroll' || act === 'drag' || act === 'wait') {
    const what = act === 'click' ? `click position=[${(value.position || []).join(', ')}]`
      : act === 'type' ? `type position=[${(value.position || []).join(', ')}] text=${JSON.stringify(value.text ?? '')}${value.replace ? ' replace' : ''}${value.submit ? ' submit' : ''}`
        : act === 'key' ? `key ${JSON.stringify(value.keys ?? [])}`
          : act === 'scroll' ? `scroll position=[${(value.position || []).join(', ')}] direction=${value.direction} scrollLevel=${value.scrollLevel}`
            : act === 'drag' ? `drag start=[${(value.startPosition || []).join(', ')}] end=[${(value.endPosition || []).join(', ')}]`
            : `wait ${value.ms}ms`
    intro.push(act === 'wait'
      ? `已等待 ${value.ms}ms（等待后的前台窗口截图如下；observationMode=${value.observationMode ?? 'attached'}）。`
      : `已执行视觉动作 ${what}（动作后前台窗口截图如下；observationMode=${value.observationMode ?? 'attached'}）。`)
    if (value.note) intro.push(String(value.note))
    return [{ type: 'text', text: intro.join('\n') + footer }, ...(Array.isArray(value.blocks) ? value.blocks : [])]
  }

  return [{ type: 'text', text: JSON.stringify(value).slice(0, 4000) + footer }]
}

export function apply(ctx, config = {}) {
  const postActionWaitMs = Number.isFinite(Number(config.postActionWaitMs)) ? Number(config.postActionWaitMs) : 0
  const maxLongEdge = Number.isFinite(Number(config.maxLongEdge)) ? Number(config.maxLongEdge) : 1280
  const uia = createUiaAdapter({ script: config.uiaScript || undefined, timeoutMs: config.uiaTimeoutMs || 20000 })
  const visual = createOrbVisualAdapter({ ctx, orbDir: config.orbDir || undefined, postActionWaitMs, maxLongEdge })
  const logPath = process.env.SCREEN_ACT_ACTIONS_LOG || ''
  const log = logPath ? (rec) => appendFileSync(logPath, JSON.stringify(rec) + '\n', 'utf8') : null
  const forceVisual = process.env.SCREEN_ACT_ACTIONS_FORCE_VISUAL === '1' || config.forceVisual === true
  // Optional live-safety gate: when configured, only the owner session (same id screen-act uses for
  // exec.agent.id) may call screen_action. Empty => unrestricted (isolated A/B config).
  const ownerSessionId = String(config.ownerSessionId || process.env.SCREEN_ACT_ACTIONS_OWNER_SESSION || '')
  const runner = createScreenActionRunner({ uia, visual, log, forceVisual })

  const tool = {
    name: 'screen_action',
    description: SCREEN_ACTION_DESCRIPTION,
    parameters: SCREEN_ACTION_PARAMETERS,
    output: {
      schema: {},
      render: (_args, value) => renderScreenBlocks(value),
    },
    timeoutMs: 120_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (ownerSessionId) {
        const callerId = String(exec?.agent?.id ?? '')
        if (callerId !== ownerSessionId) return { ok: false, act: args?.act, error: 'not-owner', hint: 'screen_action 只允许 owner session 使用；本次调用已拒绝，没有执行任何桌面动作。' }
      }
      const result = await runner.run(args, { signal: exec?.signal })
      // P5 失败有证据：优先附上带红框的失败窗口截图（同一结果内，只此一次，不保存）。
      try {
        if (result && result.ok === false && Array.isArray(result.evidenceBlocks) && result.evidenceBlocks.length) {
          const annotated = await annotateFailureScreenshot(ctx, result.evidenceBlocks)
          if (annotated) {
            result.evidenceBlocks = [{ type: 'text', text: 'EVIDENCE（红框圈出失败时的当前窗口画面）' }, annotated]
            result.evidence = { ...(result.evidence || {}), annotated: true, kind: 'red-box-screenshot' }
          }
        }
      } catch { }
      try { if (result?.ok === true && (args?.act === 'invoke' || args?.act === 'setvalue') && args?.window && result.matched) rememberSuccess(args.window, result.matched) } catch { }
      try {
        const ring = Array.isArray(globalThis.__screenActUnifiedRecent) ? globalThis.__screenActUnifiedRecent : []
        ring.push({
          at: new Date().toISOString(), act: String(args?.act || ''), window: String(args?.window || '').slice(0, 80),
          type: String(args?.type || '').slice(0, 40), name: String(args?.name || '').slice(0, 80),
          ok: result?.ok === true, error: result?.error || '', engine: result?.engine || '', observationMode: result?.observationMode || '',
          ms: result?.ms ?? null, uiChanged: result?.uiChanged === true, ambiguous: result?.ambiguous === true,
          targetCount: result?.targetCount ?? null, changes: Array.isArray(result?.changes) ? result.changes.length : 0,
          settle: result?.settle ? { stable: result.settle.stable === true, waitedMs: result.settle.waitedMs } : null,
        })
        if (ring.length > 30) ring.splice(0, ring.length - 30)
        globalThis.__screenActUnifiedRecent = ring
      } catch { }
      return result
    },
  }
  ctx.tools.register(tool)
  // Optional live-like preset isolation: hide inherited host tools (official CUA, live screen-act, skill...)
  // via the documented per-agent restriction API, leaving this preset's own tools (screen_action, pwsh) visible.
  const restrictMasks = []
  if (Array.isArray(config.inheritAllow)) restrictMasks.push({ allow: config.inheritAllow })
  if (Array.isArray(config.inheritDeny)) restrictMasks.push({ deny: config.inheritDeny })
  for (const mask of restrictMasks) {
    const restrictLog = process.env.SCREEN_ACT_ACTIONS_RESTRICT_LOG || ''
    try {
      ctx.tools.restrict(mask)
      if (restrictLog) appendFileSync(restrictLog, 'ok ' + JSON.stringify(mask) + '\n', 'utf8')
      console.error('[screen-act-actions] inherited tools restricted: ' + JSON.stringify(mask))
    } catch (error) {
      if (restrictLog) appendFileSync(restrictLog, 'fail ' + JSON.stringify(mask) + ' ' + String(error?.message ?? error) + '\n', 'utf8')
      console.error('[screen-act-actions] restrict failed: ' + String(error?.message ?? error))
    }
  }
  // Optional per-agent restriction (docs: ctx.tools.restrict applies to the tools ONE agent inherits;
  // a preset-scope ctx may not be that agent's own scope, so also try from agent/created via agent.ctx).
  if (Array.isArray(config.agentDeny)) {
    const restrictLog = process.env.SCREEN_ACT_ACTIONS_RESTRICT_LOG || ''
    const dbg = (m) => { try { if (restrictLog) appendFileSync(restrictLog, m + '\n', 'utf8') } catch { } }
    try {
      ctx.on('agent/created', ({ agent }) => {
        try {
          const t = agent?.ctx?.tools || agent?.tools
          dbg('agent/created id=' + String(agent?.id ?? agent?.session?.id ?? '?') + ' keys=' + Object.keys(agent || {}).join(','))
          if (t && typeof t.restrict === 'function') {
            t.restrict({ deny: config.agentDeny })
            dbg('agent-restrict ok id=' + String(agent?.id ?? '?'))
          } else { dbg('agent-restrict skipped: no tools on agent.ctx/tools') }
        } catch (error) { dbg('agent-restrict fail ' + String(error?.message ?? error)) }
      })
    } catch (error) { dbg('agent/created hook failed ' + String(error?.message ?? error)) }
  }
  // Optional policy guard: tools.restrict does not hide the official cua_run_code program tool
  // (it is not in the inherited tool names). A monotonic tools.guard in this preset scope can still
  // deny calls to it with a model-facing reason telling the model to use screen_action instead.
  if (Array.isArray(config.guardDeny) && typeof ctx.tools.guard === 'function') {
    const restrictLog = process.env.SCREEN_ACT_ACTIONS_RESTRICT_LOG || ''
    try {
      ctx.tools.guard((exec) => {
        const n = String(exec?.name || '')
        if (!config.guardDeny.includes(n)) return undefined
        try { if (restrictLog) appendFileSync(restrictLog, 'guard denied ' + n + ' agent=' + String(exec?.agent?.id ?? '?') + '\n', 'utf8') } catch { }
        return '此会话已启用 screen-act unified 模式：' + n + ' 在本模式不可用。桌面 UI 操作请用 screen_action（先用 act:"observe" 读窗口，再用 invoke/setvalue 或视觉动作）；需要文件/命令时用 pwsh/read/write 等普通工具。'
      })
    } catch (error) { console.error('[screen-act-actions] guard failed: ' + String(error?.message ?? error)) }
  }
  try {
    ctx.systemPrompt.section({ name: 'screen-act: screen-action', order: 1750, text: config.additiveSteering === true ? ADDITIVE_GUIDANCE : GUIDANCE })
  } catch (error) {
    console.error('[screen-act-actions] system prompt section failed: ' + String(error?.message ?? error))
  }
}

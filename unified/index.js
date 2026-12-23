// @local/screen-act-actions — DSH preset plugin exposing ONE screen_action tool.
// Multi-engine action layer: UIA semantic fast path first; orb-derived visual fallback on demand.
// Loaded by the screen-act unified preset; other presets keep their own tools. Official DSH/CUA are untouched.
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUiaAdapter } from './uia-adapter.mjs'
import { createOrbVisualAdapter } from './orb-visual-adapter.mjs'
import { createWindowOps } from './window-ops.mjs'
import { createScreenActionRunner, SCREEN_ACTION_DESCRIPTION, SCREEN_ACTION_PARAMETERS } from './screen-action-core.mjs'
import { rememberSuccess, isRemembered, windowMemorySnapshot } from './window-memory.mjs'
import { annotateFailureScreenshot } from './failure-evidence.mjs'

export const name = 'screen-act-actions'
export const inject = ['tools', 'systemPrompt', 'attachments']

﻿const GUIDANCE = [
  '【screen_action 工作法】桌面动作优先用 screen_action：先 act:"observe" 读目标窗口（window 是标题片段）；按钮 act:"invoke"，输入框 act:"setvalue"。observe 的可操作控件带 u0… ref：invoke{ref:"u0"} / setvalue{ref:"u0", value:"..."}（ref 用一次就失效）。这些走 UIA 语义快路，结果已带足够确认，不要每个动作后再额外观察。uiChanged=false 不等于失败（可访问树字段没变，但调用已成功），不要因此反复点击。',
  '【看】observe 只有空壳控件（可操作=0 且很少）时自动退 screenshot+OCR。想读屏上的字或按文字点，先 act:"screenshot"：结果带截图+OCR 文字（含 0–1000 坐标），行前有 t0… ref；click/type{ref:"t0"} 可直接用，也可 clickText{text:"..."}。ref 只用一次；不要靠肉眼估坐标。',
  '【动】click/type/key 用最近截图上的 position [x,y]（0–1000 比例）；scroll 用 direction+scrollLevel 1–10；wait 只在没有条件可等时才用。',
  '【等】动作可带 expect：{anyText:["..."], allText:["..."], windowTitle:"...", timeoutMs:3000}；同一次调用里轮询 UIA→OCR，成立立即返回（expect.ok=true），超时也返回（expect.ok=false，动作本身已执行）。anyText 要选“这一步之后才会出现”的字。视觉动作后工具会自动等画面稳定（≤0.7s）再返回，一般不用再单独 wait。',
  '【回执三态】delivered_verified=有证据；delivered_unverified=已派发但没验到（不算完成）；not_delivered=没派发/报错。只有 verified 才能说这一步做成。',
  '【直达】用户要的是结果，不是固定走法：已知站点的搜索 URL/目标页 URL 就直接 openUrl 一次到位（搜索词可直接走站内搜索 URL），不要先开首页再点搜索框；直达后仍用 screenshot/expect 确认结果对。',
  '【窗口/网址】列窗口用 {act:"windows"}，切换用 {act:"activate", windowId:"..."}（或 window 标题片段）；隐藏/最小化窗口会自动走系统托盘图标恢复（失败才 ShowWindow）。打开网址用 screen_action {act:"openUrl", url:"https://..."}，不要 pwsh 启浏览器；不要用 pwsh 的 EnumWindows/ShowWindow/SetForegroundWindow。',
  '【计划黑板】复杂任务可先 act:"plan" 传 {goal, steps:[{title,status}]} 记进度；进度变了用 plan 重传。做完（有 expect/截图证据）就直接简短总结，不需要额外验收。',
  '【小剧本】确定、无需分支的多步操作用 act:"script"：steps≤8，每步 {do:{...}, expect:{...}, retry:0}；任何一步失败/超时立即停；不确定就等结果再决定。',
  '【别钻死胡同】activate 后 screenshot 全白/OCR 0 行：最多再等 1–2 秒看一次；仍白就停下告诉用户，别再查进程/日志/PrintWindow。动作多次没变化会提示换做法；收到应急上限（120 次 / 60 图）就停。',
  '【安全】screen-act 的圆团浮窗/overlay 是宿主的一部分：禁止隐藏、关闭、移动、结束它们（包括 ShowWindow/Stop-Process/taskkill）。若工具列表还有继承来的 cua_run_code/screen_look 等旧工具，本模式不使用（会被拒）——直接忽略。',
  '【结果】engine 说明实际引擎；observationMode="none" 表示无需再观察，"attached"/"screenshot" 表示新截图已附在同一结果里。视觉动作后的附图足够时不要重复 read_image。screen_action 返回 unsupported-argument 表示参数被拒、没执行——按提示改字段。',
].join('')

// Experimental steering for the additive live-like home (official CUA + live screen-act still mounted).
// The additive live-like home does NOT use this; keep it config-gated so those configs are unchanged.
const ADDITIVE_GUIDANCE = [
  '【本会话桌面 UI 操作一律先用 screen_action】它是独立的 screen-act 工具，不是 cua 工具，因此使用它不需要事先读取 computer-use skill；不要调用 skill。',
  '凡是需要看窗口、点按钮、填输入框、读窗口文字的桌面任务：第一件事就是调用 screen_action({act:"observe", window:"窗口标题片段"})，不要先调 cua_run_code、screen_look、skill。',
  '接着用 screen_action：按钮 act:"invoke"（type:"Button", name:"..."），输入框 act:"setvalue"（type:"Edit", value:"..."）；UIA 读不到文字的窗口会自动退回真实截图。',
  '只有 screen_action 明确返回错误、提示该窗口/控件不适用，或需要它没有的交互（如滚动/拖拽）时，才考虑 cua_run_code。不要读 skill 预做准备。',
  '后台窗口：先 screen_action {act:"windows"} 看列表，再 {act:"activate", windowId:"..."}；不要用 pwsh 枚举/切换窗口，不要隐藏或结束 screen-act 自己的浮窗/进程（overlay-*）。',
  '动作后画面没变化会提示可能没生效，请换个做法；收到应急上限就停下告诉用户；不要重复截图或 read_image。',
  '动作后要等画面变化就用 expect（同一次调用里等），别先动作再单独 wait；screenshot 结果自带 OCR 文字列表，可直接 clickText。',
  'outcome 三态：delivered_verified 才算成；delivered_unverified 是已派发但没验到（不算完成）；not_delivered 是没派发。',
  '复杂任务先用 screen_action {act:"plan",plan:{goal,steps}} 写进度黑板；确定的多步操作用 {act:"script",steps:[...]}（≤8步，每步可带 expect 条件等待；失败/超时立即停；中间只回文字、最后一张截图）。',
].join('')

function elementLine(e) {
  const flags = []
  if (e.invokable === true) flags.push('可调用')
  if (e.settable === true) flags.push('可写')
  if (e.enabled === false) flags.push('不可用')
  if (e.isPassword === true) flags.push('密码框（值已脱敏）')
  let s = (e.ref ? `${e.ref} ` : '') + `[${e.type}] `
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
  if (err === 'window-ambiguous') {
    const cs = Array.isArray(value.candidates) ? value.candidates : []
    lines.push(`匹配到 ${cs.length} 个同名窗口；本次没有激活任何窗口。`)
    cs.slice(0, 20).forEach((c) => lines.push(`  ${c.id} ${JSON.stringify(c.title || '')} · pid=${c.pid ?? '?'} · ${c.w}x${c.h}${c.visible ? '' : ' [隐藏]'}${c.minimized ? ' [最小化]' : ''}`))
    lines.push('请用 act:"windows" 看 id，然后 act:"activate" 传 windowId 指定一个。')
  } else if (err === 'window-id-not-found') {
    lines.push(`找不到 id=${JSON.stringify(value.windowId ?? '')} 的窗口；请先 act:"windows" 重新看列表。`)
  } else if (err === 'window-not-found') {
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

function renderScreenBlocksBase(value) {
  if (!value || typeof value !== 'object') return [{ type: 'text', text: String(value) }]
  const settleTag = value.settle ? ` settle=${value.settle.stable ? 'stable' : 'unsettled'}` : ''
  const footer = `\n[engine=${value.engine ?? '?'} observationMode=${value.observationMode ?? '?'}${settleTag}${value.outcome ? ' outcome=' + value.outcome : ''}]`
  const intro = []
  if (value.act === 'plan') {
    const b = value.board || {}
    intro.push('任务黑板：' + (b.goal ? JSON.stringify(String(b.goal)) : '（还没设目标）'))
    const ss = Array.isArray(b.steps) ? b.steps : []
    ss.forEach((x, i) => intro.push(`  ${i + 1}. [${x.status || 'pending'}] ${x.title || ''}`))
    if (b.note) intro.push('备注：' + String(b.note))
    intro.push('每次 action 结果末尾会带当前计划进度；换任务或进度变了请再用 act:"plan" 传完整 steps 更新。')
    return [{ type: 'text', text: intro.join('\n') + footer }]
  }
  if (value.act === 'script') {
    const steps = Array.isArray(value.steps) ? value.steps : []
    const head = value.ok === false
      ? `小剧本中止${value.failedStep ? ' · 第 ' + value.failedStep + ' 步' : ''} · 共执行 ${steps.length} 步`
      : `小剧本完成 · ${steps.length} 步`
    const rows = steps.map((x) => `  ${x.i}. ${x.act || '?'} ${x.ok ? '✓' : '✗'}${x.ms != null ? ' ' + x.ms + 'ms' : ''}${x.title ? ' · ' + x.title : ''}${x.expect ? ' · 条件' + (x.expect.ok ? '✓' : '✗') + ' ' + (x.expect.what || '') + (x.expect.ok ? '' : ' · ' + (x.expect.observed || '')) : ''}${x.ok === false && x.error ? ' · ' + x.error : ''}`)
    const lines = [head, ...rows]
    if (value.hint) lines.push(String(value.hint))
    return [{ type: 'text', text: lines.join('\n') + footer }, ...(Array.isArray(value.blocks) ? value.blocks : []), ...(Array.isArray(value.evidenceBlocks) ? value.evidenceBlocks : [])]
  }
  if (value.ok === false) {
    const evLine = value.evidence ? '\nEVIDENCE：后面的附图是失败时的当前画面，用来一起找原因。' : ''
    return [{ type: 'text', text: failureText(value) + footer + evLine }, ...(Array.isArray(value.evidenceBlocks) ? value.evidenceBlocks : [])]
  }

  const act = value.act

  if (act === 'observe') {
    intro.push(`UIA 观察 · 窗口 "${value.window ?? ''}" · ${value.count ?? 0} 个控件（${value.actionableCount ?? 0} 个可操作）`)
    intro.push(elementsText(value))
    return [{ type: 'text', text: intro.join('\n') + footer }]
  }

  if (act === 'openUrl') {
    intro.push('已请求系统默认浏览器打开：' + String(value.url || ''))
    if (value.note) intro.push(String(value.note))
    return [{ type: 'text', text: intro.join('\n') + footer }]
  }

  if (act === 'windows') {
    const ws = Array.isArray(value.windows) ? value.windows : []
    intro.push(`顶层窗口 ${value.count ?? ws.length} 个（foregroundId=${value.foregroundId ?? '?'}）。[前台] / [隐藏] / [最小化] 是状态。`)
    for (const w of ws.slice(0, 60)) intro.push(`  ${w.id} ${w.foreground ? '[前台]' : ''}${w.visible === false ? '[隐藏]' : ''}${w.minimized ? '[最小化]' : ''} ${JSON.stringify(w.title || '')} · pid=${w.pid ?? '?'} · ${w.process || ''} · ${w.w}x${w.h} @${w.x},${w.y}`)
    intro.push('要操作后台窗口：用 act:"activate"，给 windowId（推荐）或 window 标题片段。不要用 pwsh Win32 切窗。')
    return [{ type: 'text', text: intro.join('\n') + footer }]
  }

  if (act === 'activate') {
    const t = value.target || {}
    intro.push(`已激活窗口 ${t.id || ''} ${JSON.stringify(t.title || '')} · pid=${t.pid ?? '?'}${value.foreground === true ? '（已在前台）' : '（已显示，但未确认到前台）'}`)
    if (value.hint) intro.push(String(value.hint))
    if (value.note) intro.push(String(value.note))
    intro.push('现在可以用 act:"observe"（window 标题片段）读 UIA，或 act:"screenshot" 看当前画面。')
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
    if (value.screenText && Array.isArray(value.screenText.lines) && value.screenText.lines.length) {
      intro.push('OCR 文字（每行有 ref id：可直接 act:"click", ref:"t0" 或 act:"type", ref:"t0", value:"..."；也可 clickText{text:"..."}。ref 只用一次；坐标只是参考）：')
      const lines = value.screenText.lines.slice(0, 60)
      lines.forEach((l, i) => intro.push(`  t${i}: ${JSON.stringify(String(l.text || ''))} @${Math.round(Number(l.x) || 0)},${Math.round(Number(l.y) || 0)}`))
      if (value.screenText.count > lines.length) intro.push(`  … 还有 ${Number(value.screenText.count) - lines.length} 行未列出`)
    } else if (value.screenText && value.screenText.error) {
      intro.push('（本地 OCR 这次失败了：' + String(value.screenText.error).slice(0, 80) + '）')
    }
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

export function renderScreenBlocks(value) {
  const blocks = renderScreenBlocksBase(value)
  const ex = value && typeof value === 'object' && value.expect && typeof value.expect === 'object' && !Array.isArray(value.steps) ? value.expect : null
  if (ex && Array.isArray(blocks) && blocks.length) {
    let line = '\n等待条件 ' + (ex.ok === true ? '✓' : '✗')
    if (ex.what) line += ' · ' + String(ex.what).slice(0, 200)
    if (ex.ms !== null && ex.ms !== undefined) line += ' · ' + ex.ms + 'ms'
    if (ex.ok !== true) {
      if (ex.error) line += ' · ' + ex.error
      else if (ex.timeout) line += ' · 超时'
      if (ex.observed) line += '\n  最后看到：' + String(ex.observed).slice(0, 200)
    }
    const at = blocks.findIndex((b) => b && b.type === 'text')
    if (at >= 0) blocks[at] = { ...blocks[at], text: String(blocks[at].text || '') + line }
  }
  if (value && value.outcome === 'delivered_unverified' && blocks.length) {
    const at = blocks.findIndex((b) => b && b.type === 'text')
    if (at >= 0) blocks[at] = { ...blocks[at], text: String(blocks[at].text || '') + '\n⚠ outcome=delivered_unverified：已派发但没有验证到结果——这不算完成。补 expect 或下一步观察确认。' }
  }
  return blocks
}

export function apply(ctx, config = {}) {
  const postActionWaitMs = Number.isFinite(Number(config.postActionWaitMs)) ? Number(config.postActionWaitMs) : 0
  const maxLongEdge = Number.isFinite(Number(config.maxLongEdge)) ? Number(config.maxLongEdge) : 1280
  const uia = createUiaAdapter({ script: config.uiaScript || undefined, timeoutMs: config.uiaTimeoutMs || 20000 })
  const visual = createOrbVisualAdapter({ ctx, orbDir: config.orbDir || undefined, postActionWaitMs, maxLongEdge })
  const windowOps = createWindowOps({ timeoutMs: Number.isFinite(Number(config.windowTimeoutMs)) ? Number(config.windowTimeoutMs) : 15000 })
  const logPath = process.env.SCREEN_ACT_ACTIONS_LOG || ''
  const log = logPath ? (rec) => appendFileSync(logPath, JSON.stringify(rec) + '\n', 'utf8') : null
  const forceVisual = process.env.SCREEN_ACT_ACTIONS_FORCE_VISUAL === '1' || config.forceVisual === true
  // Optional live-safety gate: when configured, only the owner session (same id screen-act uses for
  // exec.agent.id) may call screen_action. Empty => unrestricted (isolated A/B config).
  const ownerSessionId = String(config.ownerSessionId || process.env.SCREEN_ACT_ACTIONS_OWNER_SESSION || '')
  const runner = createScreenActionRunner({ uia, visual, windowOps, log, forceVisual })
  // 0.70.1 通用止损/预算：不针对某个应用或场景，适用于全部 screen_action 任务。
  const maxCallsPerTurn = Number.isFinite(Number(config.maxCallsPerTurn)) ? Number(config.maxCallsPerTurn) : 120
  const maxImagesPerTurn = Number.isFinite(Number(config.maxImagesPerTurn)) ? Number(config.maxImagesPerTurn) : 60
  const budgetByAgent = new Map()
  const planBoardByAgent = new Map()
  // S3 task ledger: local JSONL (disabled with SCREEN_ACT_LEDGER=0; path override SCREEN_ACT_LEDGER_DIR).
  const ledgerEnabled = String(process.env.SCREEN_ACT_LEDGER || '1') !== '0'
  const ledgerDir = process.env.SCREEN_ACT_LEDGER_DIR || join(process.env.LOCALAPPDATA || process.env.APPDATA || homedir() || tmpdir(), 'screen-act', 'ledger')
  const ledgerFile = join(ledgerDir, 'task-ledger.jsonl')
  const ledgerStateByAgent = new Map()
  let ledgerDirReady = false
  function appendLedger(rec) {
    if (!ledgerEnabled) return
    try {
      if (!ledgerDirReady) { mkdirSync(ledgerDir, { recursive: true }); ledgerDirReady = true }
      appendFileSync(ledgerFile, JSON.stringify(rec) + '\n', 'utf8')
    } catch { }
  }
  function ledgerOf(key) {
    let st = ledgerStateByAgent.get(key)
    if (!st) { st = { goal: '', startedAt: Date.now(), actions: 0, verified: 0, unverified: 0, notDelivered: 0, totalMs: 0 }; ledgerStateByAgent.set(key, st) }
    return st
  }
  const planMarks = { done: '✓', doing: '▶', failed: '✗', pending: '·' }
  function boardLineOf(b) {
    if (!b) return ''
    const st = Array.isArray(b.steps) ? b.steps : []
    const done = st.filter((x) => x.status === 'done').length
    const marks = st.slice(0, 8).map((x) => (planMarks[x.status] || '·') + String(x.title || '').replace(/\s+/g, ' ').slice(0, 30))
    return '🗒 计划 ' + (b.goal ? '「' + String(b.goal).slice(0, 80) + '」 ' : '') + done + '/' + st.length + (marks.length ? '：' + marks.join(' → ') : '') + (b.note ? ' · ' + String(b.note).slice(0, 80) : '')
  }
  function normalizeBoard(plan, prev) {
    const pp = plan && typeof plan === 'object' ? plan : {}
    const goal = typeof pp.goal === 'string' ? pp.goal.slice(0, 200) : (typeof prev?.goal === 'string' ? prev.goal : '')
    const src = Array.isArray(pp.steps) ? pp.steps : (Array.isArray(prev?.steps) ? prev.steps : [])
    const steps = src.slice(0, 12).map((x, i) => {
      if (typeof x === 'string') return { title: x.slice(0, 80), status: 'pending' }
      const title = String(x?.title ?? x?.label ?? x?.name ?? ('步骤' + (i + 1))).slice(0, 80)
      const status = ['pending', 'doing', 'done', 'failed'].includes(String(x?.status)) ? String(x.status) : 'pending'
      return { title, status }
    })
    return { goal, steps, note: typeof pp.note === 'string' ? pp.note.slice(0, 200) : (typeof prev?.note === 'string' ? prev.note : '') }
  }
  const isImageBlock = (b) => !!(b && typeof b === 'object' && String(b.type || '').toLowerCase().includes('image'))
  const imageKeyOf = (b) => String(b?.attachment?.attachmentId || b?.attachment?.id || b?.attachment?.url || '')
  // Signature of one concrete visual action. Used only to block the SAME no-effect action, not the whole turn.
  const actionSignature = (a) => {
    if (!a || typeof a !== 'object') return ''
    const p = Array.isArray(a.position) ? a.position.join(',') : ''
    const actName = String(a.act || '')
    if (actName === 'click') return ['click', p, a.button || 'left', a.count || 1].join('|')
    if (actName === 'type') return ['type', p, String(a.value ?? '')].join('|')
    if (actName === 'key') return 'key|' + String(a.key || (Array.isArray(a.keys) ? a.keys.join('+') : ''))
    if (actName === 'clickText') return ['clickText', String(a.text || ''), a.index ?? 0].join('|')
    if (actName === 'scroll') return ['scroll', p, a.direction || '', a.scrollLevel ?? ''].join('|')
    if (actName === 'drag') return ['drag', (a.startPosition || []).join(','), (a.endPosition || []).join(',')].join('|')
    return ''
  }
  try {
    ctx.on('session/event', (session, event) => {
      if (event && (event.type === 'user/message' || event.type === 'turn/start' || event.type === 'turn/end')) budgetByAgent.clear()
    })
  } catch { }

  const tool = {
    name: 'screen_action',
    description: SCREEN_ACTION_DESCRIPTION,
    parameters: SCREEN_ACTION_PARAMETERS,
    output: {
      schema: {},
      render: (_args, value) => {
        const blocks = renderScreenBlocks(value)
        const extra = []
        if (value && typeof value.budgetNote === 'string' && value.budgetNote) extra.push(value.budgetNote)
        if (value && typeof value.boardLine === 'string' && value.boardLine) extra.push(value.boardLine)
        if (extra.length) {
          const at = blocks.findIndex((b) => b && b.type === 'text')
          if (at >= 0) blocks[at] = { ...blocks[at], text: String(blocks[at].text || '') + '\n' + extra.join('\n') }
          else blocks.unshift({ type: 'text', text: extra.join('\n') })
        }
        return blocks
      },
    },
    timeoutMs: 120_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (ownerSessionId) {
        const callerId = String(exec?.agent?.id ?? '')
        if (callerId !== ownerSessionId) return { ok: false, act: args?.act, error: 'not-owner', outcome: 'not_delivered', hint: 'screen_action 只允许 owner session 使用；本次调用已拒绝，没有执行任何桌面动作。' }
      }
      const budgetKey = String(exec?.agent?.id || '')
      if (args?.act === 'plan') {
        const prev = planBoardByAgent.get(budgetKey) || null
        const board = normalizeBoard(args?.plan, prev)
        if (args?.plan && typeof args.plan === 'object') {
          planBoardByAgent.set(budgetKey, board)
          const st = ledgerOf(budgetKey)
          if (board.goal && board.goal !== st.goal) { st.goal = board.goal; st.startedAt = Date.now(); st.actions = 0; st.verified = 0; st.unverified = 0; st.notDelivered = 0; st.totalMs = 0 }
          appendLedger({ kind: 'contract', ts: new Date().toISOString(), goal: board.goal, steps: Array.isArray(board.steps) ? board.steps.length : 0 })
        }
        return { ok: true, act: 'plan', board }
      }
      const budgetNow = Date.now()

      let budget = budgetByAgent.get(budgetKey)
      if (!budget || budgetNow - budget.lastAt > 180000) {
        budget = { calls: 0, images: 0, lastImg: '', noChange: 0, lastAt: budgetNow, halted: '', noEffectSig: '', unverified: 0, recentStates: [] }
        budgetByAgent.set(budgetKey, budget)
      }
      if (budget.halted) {
        return { ok: false, act: args?.act, error: 'screen-action-stopped', outcome: 'not_delivered', halted: budget.halted, boardLine: boardLineOf(planBoardByAgent.get(budgetKey)), hint: '已到本轮应急上限，已停止。请把卡住的地方告诉用户，不要继续尝试。' }
      }
      const sigNow = actionSignature(args)
      if (budget.noEffectSig && sigNow && budget.noEffectSig === sigNow) {
        return {
          ok: false, act: args?.act, error: 'no-effect', outcome: 'not_delivered', boardLine: boardLineOf(planBoardByAgent.get(budgetKey)),
          hint: '同一个动作上一次做后画面没有变化（这一步没生效）。不要原样重复；换个做法（clickText / 重新 screenshot / 换焦点），或告诉用户卡在哪里。',
        }
      }
      const result = await runner.run(args, { signal: exec?.signal })
      if (result && typeof result === 'object') {
        const usedSubsteps = Number.isFinite(Number(result.substeps)) && Number(result.substeps) > 0 ? Math.max(1, Math.round(Number(result.substeps))) : 1
        budget.calls += usedSubsteps
        budget.lastAt = Date.now()
        if (result.ok === true) budget.noEffectSig = ''
        if (result.outcome === 'delivered_verified') budget.unverified = 0
        else if (result.outcome === 'delivered_unverified') {
          budget.unverified = Number(budget.unverified) + 1
          if (budget.unverified >= 3) {
            result.budgetNote = (result.budgetNote ? result.budgetNote + '\n' : '') + '⚠ 连续 ' + budget.unverified + ' 步 outcome=delivered_unverified：还没有验证到进展。停下来补 expect / screenshot 的证据，或把卡住的地方告诉用户。'
            budget.unverified = 0
          }
        }
        const allBlocks = [...(Array.isArray(result.blocks) ? result.blocks : []), ...(Array.isArray(result.evidenceBlocks) ? result.evidenceBlocks : [])]
        const imgs = allBlocks.filter(isImageBlock)
        if (imgs.length) budget.images += imgs.length
        const sig = imgs.map(imageKeyOf).filter(Boolean).join('|')
        if (sig && result.ok === true) {
          const sameAsLast = !!budget.lastImg && sig === budget.lastImg
          const seenBefore = Array.isArray(budget.recentStates) && budget.recentStates.includes(sig)
          if (sameAsLast) budget.noChange += 1
          else budget.noChange = 0
          budget.lastImg = sig
          if (budget.noChange >= 2) {
            budget.noChange = 0
            budget.noEffectSig = sigNow
            result.budgetNote = (result.budgetNote ? result.budgetNote + '\n' : '') + '⚠ 做了这个动作后画面连续 2 次没有变化，可能没生效。不要原样重复同一个动作；换一种做法（clickText / 重新 screenshot / 换焦点）或告诉用户卡在哪。'
          }
          if (!sameAsLast && seenBefore) {
            result.budgetNote = (result.budgetNote ? result.budgetNote + '\n' : '') + '⚠ 画面回到了前几步出现过的状态（可能绕圈）。换个思路，或把卡住的地方告诉用户。'
          }
          const recent = Array.isArray(budget.recentStates) ? budget.recentStates : []
          recent.push(sig)
          if (recent.length > 8) recent.shift()
          budget.recentStates = recent
        }
        if (maxCallsPerTurn > 0 && budget.calls >= maxCallsPerTurn) budget.halted = 'calls'
        else if (maxImagesPerTurn > 0 && budget.images >= maxImagesPerTurn) budget.halted = 'images'
        if (budget.halted) result.budgetNote = (result.budgetNote ? result.budgetNote + '\n' : '') + '⚠ 已达本轮应急上限（调用 ' + budget.calls + ' 次 / 图片 ' + budget.images + ' 张）。已暂停；请向用户说明卡住的位置。'
      }
      if (result && typeof result === 'object') {
        const st = ledgerOf(budgetKey)
        st.actions += 1
        st.totalMs += Number(result.ms) || 0
        if (result.outcome === 'delivered_verified') st.verified += 1
        else if (result.outcome === 'delivered_unverified') st.unverified += 1
        else if (result.outcome === 'not_delivered') st.notDelivered += 1
        appendLedger({ kind: 'action', ts: new Date().toISOString(), act: String(args?.act || ''), ok: result.ok === true, outcome: result.outcome || '', ms: Number.isFinite(Number(result.ms)) ? Number(result.ms) : null, error: result.error || '' })
      }
      try { if (result && typeof result === 'object') result.boardLine = boardLineOf(planBoardByAgent.get(budgetKey)) } catch { }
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
  // 0.70.1: hard guard — no pwsh Win32 window juggling / touching screen-act's own overlay.
  if (config.blockUnsafeShell !== false) {
    try {
      if (typeof ctx.tools.guard === 'function') {
        ctx.tools.guard((exec) => {
          if (String(exec?.name || '') !== 'pwsh') return undefined
          const a = exec?.arguments
          const cmd = typeof a === 'string' ? a : String(a?.command || '')
          if (!cmd) return undefined
          const win32 = /ShowWindow(?:Async)?\s*\(|SetForegroundWindow\s*\(|SetWindowPos\s*\(|SwitchToThisWindow\s*\(|EnumWindows\s*\(|AttachThreadInput\s*\(/i.test(cmd)
          const own = /(?:Stop-Process|taskkill)[^\n]*(?:overlay-|screen-act)|(?:overlay-|screen-act)[^\n]*(?:Stop-Process|taskkill)/i.test(cmd)
          const browserExe = /Start-Process[^\n]*(?:msedge|chrome|firefox)\.exe/i.test(cmd) || /(?:msedge|chrome|firefox)\.exe[^\n]*--user-data-dir/i.test(cmd)
          if (!win32 && !own && !browserExe) return undefined
          if (browserExe) return 'screen-act unified：不要用 pwsh Start-Process 直接启动浏览器 exe（低完整性会崩）。用 screen_action {act:"openUrl", url:"https://..."}，或通过桌面开始菜单/快捷方式启动。'
          return 'screen-act unified：不要用 pwsh 做窗口枚举/切换，也不要隐藏或结束 screen-act 自己的浮窗/进程。要切换后台窗口请用 screen_action {act:"windows"} 然后 {act:"activate", windowId:"..."}；做不到就停下告诉用户。'
        })
      }
    } catch (error) { console.error('[screen-act-actions] safety guard failed: ' + String(error?.message ?? error)) }
  }
  try {
    ctx.systemPrompt.section({ name: 'screen-act: screen-action', order: 1750, text: config.additiveSteering === true ? ADDITIVE_GUIDANCE : GUIDANCE })
  } catch (error) {
    console.error('[screen-act-actions] system prompt section failed: ' + String(error?.message ?? error))
  }
}

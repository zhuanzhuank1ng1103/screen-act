// Pure, no-desktop contract tests for the isolated screen_action prototype.
import assert from 'node:assert/strict'
import { createScreenActionRunner, SCREEN_ACTION_PARAMETERS, CLEAN_ACTS } from './screen-action-core.mjs'
import { renderScreenBlocks, apply } from './index.js'
import { createOrbVisualAdapter } from './orb-visual-adapter.mjs'

let pass = 0
const ok = (cond, msg) => { assert.ok(cond, msg); pass++ }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); pass++ }

const wpfEls = [
  { type: 'Text', name: 'WPF-CODE-42', aid: '', value: '', enabled: true, invokable: false, settable: false },
  { type: 'Edit', name: '', aid: '', value: '', enabled: true, invokable: false, settable: true },
  { type: 'Button', name: 'WPF CONFIRM', aid: '', value: '', enabled: true, invokable: true, settable: false },
]
function mocks() {
  const calls = []
  const uia = { execute: async (a) => {
    calls.push(['uia', a.act])
    if (a.act === 'observe') return { ok: true, act: 'observe', window: a.window, count: wpfEls.length, elements: wpfEls, hasUia: true, uiaActionable: true }
    if (a.act === 'setvalue') return { ok: true, act: 'setvalue', window: a.window, matched: wpfEls[1], uiChanged: true, hasUia: true, uiaActionable: true, elements: wpfEls, count: wpfEls.length, requestedValue: a.value }
    if (a.act === 'invoke') return { ok: true, act: 'invoke', window: a.window, matched: wpfEls[2], uiChanged: false, hasUia: true, uiaActionable: true, elements: wpfEls, count: wpfEls.length }
    return { ok: false, error: 'uia-bad-action' }
  } }
  const visual = { execute: async (a) => { calls.push(['visual', a.act]); return a.act === 'screenshot' ? { ok: true, act: 'screenshot', blocks: [{ type: 'text', text: 'IMG' }], observationMode: 'screenshot' } : { ok: true, act: a.act, blocks: [], observationMode: 'screenshot' } } }
  return { calls, uia, visual }
}

{
  const { calls, uia, visual } = mocks()
  const runner = createScreenActionRunner({ uia, visual })
  const r = await runner.run({ act: 'observe', window: 'W', engine: 'visual', uiaAvailable: false })
  eq(calls, [['uia', 'observe']], 'observe 走 UIA，模型不能指定 engine')
  ok(r.engine === 'uia' && r.observationMode === 'uia' && Array.isArray(r.elements), 'observe 返回 UIA 状态')
  ok(renderScreenBlocks(r)[0].text.includes('WPF-CODE-42'), 'render 列出控件文字')
  ok(SCREEN_ACTION_PARAMETERS.properties.engine === undefined, 'schema 不暴露 engine')
}
{
  const { calls, uia, visual } = mocks()
  const runner = createScreenActionRunner({ uia, visual })
  let r = await runner.run({ act: 'setvalue', window: 'W', type: 'Edit', value: 'hello' })
  eq(calls, [['uia', 'setvalue']], 'setvalue 走 UIA')
  ok(r.engine === 'uia' && r.observationMode === 'none', 'setvalue uiChanged=true → observationMode none')
  ok(!('elements' in r), 'none 模式不携带冗余 elements')
  eq(JSON.parse(JSON.stringify(r)).observationMode, 'none', '结果 lossless JSON')
  const txt = renderScreenBlocks(r)[0].text
  ok(txt.includes('"hello"') && txt.includes('无需额外观察'), 'setvalue render 说明写入值与无需观察')
  r = await runner.run({ act: 'invoke', window: 'W', type: 'Button', name: 'WPF CONFIRM' })
  ok(r.engine === 'uia' && r.observationMode === 'uia' && Array.isArray(r.elements), 'invoke uiChanged=false → observationMode uia')
  const t2 = renderScreenBlocks(r)[0].text
  ok(t2.includes('InvokePattern.Invoke() 调用成功') && t2.includes('不是动作失败'), 'invoke render 不再把 uiChanged=false 说成可疑失败')
  const wfVia = renderScreenBlocks({ ok: true, act: 'invoke', engine: 'uia', observationMode: 'none', uiChanged: true, matched: { type: 'Button', name: 'SUBMIT' }, via: 'BM_CLICK' })[0].text
  ok(wfVia.includes('BM_CLICK'), 'WinForms 路径如实标注 via=BM_CLICK，不假称 InvokePattern')
  const wfSet = renderScreenBlocks({ ok: true, act: 'setvalue', engine: 'uia', observationMode: 'none', uiChanged: true, requestedValue: 'STEP-42', matched: { type: 'Edit', name: '' }, via: 'WM_SETTEXT' })[0].text
  ok(wfSet.includes('WM_SETTEXT') && wfSet.includes('STEP-42'), 'WinForms 写入如实标注 via=WM_SETTEXT 与写入值')
}
{
  const { calls, uia, visual } = mocks()
  const runner = createScreenActionRunner({ uia, visual })
  let r = await runner.run({ act: 'invoke', window: 'W' })
  ok(r.ok === true, 'mock invoke missing implicit fields still works')
  r = await runner.run({ act: 'dance' })
  ok(r.ok === false && r.error === 'bad-act', '未知 act 报 bad-act')
  r = await runner.run({ act: 'invoke' })
  ok(r.ok === false && r.error === 'window-required', 'invoke 缺 window 报 window-required')
  eq(calls.length, 1, '校验失败不调用任何适配器')
}
{
  // UIA window exists but exposes zero elements -> observe falls back to a real screenshot path.
  const calls = []
  const uia = { execute: async (a) => ({ ok: true, act: 'observe', window: a.window, count: 0, elements: [], actionableCount: 0, hasUia: false, uiaActionable: false }) }
  const visual = { execute: async (a) => { calls.push(a.act); return { ok: true, act: 'screenshot', blocks: [{ type: 'text', text: 'no-uia image' }], observationMode: 'screenshot' } } }
  const runner = createScreenActionRunner({ uia, visual })
  const r = await runner.run({ act: 'observe', window: 'NoUIA' })
  ok(r.ok === true && r.engine === 'visual' && r.fallbackFrom === 'uia-observe', 'UIA 空壳 → 视觉 observe 兜底')
  eq(calls, ['screenshot'], '兜底调用视觉 screenshot')
  ok(renderScreenBlocks(r)[0].text.includes('退回视觉观察'), 'render 说明兜底来源')
}
{
  // forceVisual diagnostic switch maps observe→screenshot and never touches UIA.
  const calls = []
  const uia = { execute: async (a) => { calls.push(['uia', a.act]); return { ok: true } } }
  const visual = { execute: async (a) => { calls.push(['visual', a.act]); return { ok: true, act: 'screenshot', blocks: [], observationMode: 'screenshot' } } }
  const runner = createScreenActionRunner({ uia, visual, forceVisual: true })
  const r = await runner.run({ act: 'observe', window: 'W' })
  eq(calls, [['visual', 'screenshot']], 'forceVisual：observe 走视觉 screenshot')
  ok(r.engine === 'visual', 'forceVisual engine=visual')
}
{
  // visual adapter input validation happens before any orb backend/native call (pure).
  const v = createOrbVisualAdapter({ ctx: {}, orbDir: 'Z:/definitely-not-there' })
  let r = await v.execute({ act: 'type', value: 'x' })
  ok(r.ok === false && r.error === 'position-required', 'type 缺 position 给清晰错误（不抛 TypeError）')
  r = await v.execute({ act: 'click', position: [2000, 10] })
  ok(r.ok === false && r.error === 'position-invalid', 'position 越界给 position-invalid')
  r = await v.execute({ act: 'nonsense' })
  ok(r.ok === false && r.error === 'visual-bad-action', '视觉未知 act 报 visual-bad-action')
}
{
  // Optional live safety gate: ownerSessionId restricts tool execution to that session id.
  const tools = []; const ctx = { tools: { register: (t) => tools.push(t) }, systemPrompt: { section: () => { } }, attachments: {} }
  apply(ctx, { ownerSessionId: 'owner-1' })
  ok(tools.length === 1 && tools[0].name === 'screen_action', 'apply 注册唯一 screen_action 工具')
  const r = await tools[0].execute({ act: 'observe', window: 'X' }, { agent: { id: 'intruder' } })
  ok(r.ok === false && r.error === 'not-owner', '非 owner session 被拒绝')
  const text = renderScreenBlocks(r)[0].text
  ok(text.includes('not-owner'), '拒绝结果可渲染且不抛错')
}
{
  // wait/scroll added for breadth; pure input validation must happen before any orb backend load.
  ok(CLEAN_ACTS.includes('wait') && CLEAN_ACTS.includes('scroll'), 'schema 含 wait/scroll')
  ok(SCREEN_ACTION_PARAMETERS.properties.ms && SCREEN_ACTION_PARAMETERS.properties.direction && SCREEN_ACTION_PARAMETERS.properties.scrollLevel, 'schema 含 wait/scroll 参数')
  const v = createOrbVisualAdapter({ ctx: {}, orbDir: 'Z:/definitely-not-there' })
  let r = await v.execute({ act: 'scroll', direction: 'up', scrollLevel: 3 })
  ok(r.ok === false && r.error === 'position-required', 'scroll 缺 position → position-required')
  r = await v.execute({ act: 'scroll', position: [1, 2], direction: 'left', scrollLevel: 3 })
  ok(r.ok === false && r.error === 'direction-invalid', 'scroll 方向非法 → direction-invalid')
  r = await v.execute({ act: 'scroll', position: [1, 2], direction: 'up', scrollLevel: 99 })
  ok(r.ok === false && r.error === 'scrollLevel-invalid', 'scroll 等级非法 → scrollLevel-invalid')
  r = await v.execute({ act: 'wait', ms: -1 })
  ok(r.ok === false && r.error === 'ms-invalid', 'wait ms 非法 → ms-invalid')
  const t = renderScreenBlocks({ ok: true, act: 'wait', ms: 100, engine: 'visual', observationMode: 'attached', blocks: [] })[0].text
  ok(t.includes('已等待 100ms'), 'wait render 可读')
  const t2 = renderScreenBlocks({ ok: true, act: 'scroll', position: [500, 500], direction: 'down', scrollLevel: 3, engine: 'visual', observationMode: 'attached', blocks: [] })[0].text
  ok(t2.includes('scroll') && t2.includes('down') && t2.includes('scrollLevel=3'), 'scroll render 可读')
  ok(CLEAN_ACTS.includes('drag') && SCREEN_ACTION_PARAMETERS.properties.startPosition && SCREEN_ACTION_PARAMETERS.properties.endPosition, 'schema 含 drag 参数')
  r = await v.execute({ act: 'drag', startPosition: [100, 100] })
  ok(r.ok === false && r.error === 'position-required', 'drag 缺 endPosition → position-required')
  r = await v.execute({ act: 'drag', startPosition: [100, 100], endPosition: [2000, 100] })
  ok(r.ok === false && r.error === 'position-invalid', 'drag 坐标越界 → position-invalid')
  const t3 = renderScreenBlocks({ ok: true, act: 'drag', startPosition: [100, 100], endPosition: [500, 500], engine: 'visual', observationMode: 'attached', blocks: [] })[0].text
  ok(t3.includes('drag') && t3.includes('start=[100, 100]') && t3.includes('end=[500, 500]'), 'drag render 可读')
}
console.log(`screen-action tests ${pass}/${pass} pass`)

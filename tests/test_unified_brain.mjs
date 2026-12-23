import test from 'node:test'
import assert from 'node:assert/strict'
import { renderScreenBlocks, apply } from '../unified/index.js'
import { runScriptAction } from '../unified/script-runner.mjs'
import { clickTextAction, rankTextMatches } from '../unified/semantic-actions.mjs'
import { createScreenActionRunner, SCREEN_ACTION_PARAMETERS } from '../unified/screen-action-core.mjs'

test('0.70.2 regression: render plan/script must not throw (intro is initialized before branches)', () => {
  const plan = renderScreenBlocks({ ok: true, act: 'plan', board: { goal: '目标', steps: [{ title: '步骤 A', status: 'doing' }, { title: '步骤 B', status: 'done' }] } })
  assert.ok(plan.length === 1 && plan[0].text.includes('任务黑板') && plan[0].text.includes('步骤 B'))
  const script = renderScreenBlocks({ ok: true, act: 'script', steps: [{ i: 1, act: 'clickText', ok: true, ms: 4 }], blocks: [] })
  assert.ok(script.length === 1 && script[0].text.includes('小剧本完成') && script[0].text.includes('clickText'))
  const failed = renderScreenBlocks({ ok: false, act: 'script', error: 'expect-timeout', failedStep: 2, steps: [{ i: 1, act: 'click', ok: true }, { i: 2, act: 'type', ok: true, expect: { ok: false, what: '屏幕文字', observed: '看不到' } }], hint: '停在第 2 步', evidenceBlocks: [] })
  assert.ok(failed[0].text.includes('小剧本中止') && failed[0].text.includes('停在第 2 步'))
})

test('script runner executes sequential steps, strips intermediate images, and returns substeps count', async () => {
  let calls = 0
  const seen = []
  const r = await runScriptAction({
    action: { act: 'script', steps: [{ act: 'clickText', text: 'A' }, { act: 'type', position: [10, 20], value: 'B' }] },
    runStep: async (step) => { calls++; seen.push(step); return { ok: true, ms: 7, blocks: [{ type: 'text', text: 'ignored' }, { type: 'image', attachment: { attachmentId: 'img' + calls } }] } },
    uia: null, windowOps: null, signal: null,
  })
  assert.equal(r.ok, true)
  assert.equal(r.substeps, 2)
  assert.equal(r.steps.length, 2)
  assert.equal(r.steps[0].ok, true)
  assert.equal(r.blocks.length, 1, 'only the final screenshot survives')
  assert.equal(r.blocks[0].attachment.attachmentId, 'img2')
  assert.equal(calls, 2)
  assert.deepEqual(seen[0], { act: 'clickText', text: 'A' })
})

test('script runner fails fast and does not execute later steps after a failed action', async () => {
  let calls = 0
  const r = await runScriptAction({
    action: { act: 'script', steps: [{ act: 'clickText', text: 'A' }, { act: 'click', position: [1, 2] }] },
    runStep: async () => { calls++; return calls === 1 ? { ok: false, act: 'clickText', error: 'text-not-found', hint: '没找到' } : { ok: true } },
    uia: null, windowOps: null, signal: null,
  })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'script-step-failed')
  assert.equal(r.failedStep, 1)
  assert.equal(calls, 1)
  assert.equal(r.steps.length, 1)
})

test('script step retry: re-runs a repeatable step and its expect up to retry times', async () => {
  let n = 0
  const r = await runScriptAction({
    action: { act: 'script', steps: [{ do: { act: 'click', position: [5, 5] }, expect: { windowTitle: 'Demo', timeoutMs: 300 }, retry: 1 }] },
    runStep: async () => { n++; return { ok: true, ms: 2 } },
    uia: null,
    windowOps: { list: async () => ({ ok: true, windows: [{ title: n >= 2 ? 'Demo' : 'Other' }] }) },
    signal: null,
  })
  assert.equal(r.ok, true)
  assert.equal(n, 2)
  assert.equal(r.steps[0].attempts, 2)
  assert.equal(r.steps[0].expect.ok, true)
})

test('script expect can verify text via UIA and windowTitle via window list without any screenshot', async () => {
  let observed = 0
  const r = await runScriptAction({
    action: { act: 'script', steps: [{ do: { act: 'click', window: 'Demo', position: [1, 1] }, expect: { anyText: ['你好'], windowTitle: 'Demo', timeoutMs: 300 } }] },
    runStep: async () => ({ ok: true, ms: 1 }),
    uia: { observe: async () => { observed++; return { ok: true, elements: [{ name: '你好', value: '' }] } } },
    windowOps: { list: async () => ({ ok: true, windows: [{ title: 'Demo window' }] }) },
    signal: null,
  })
  assert.equal(r.ok, true)
  assert.ok(observed >= 1)
  assert.equal(r.steps[0].expect.ok, true)
})

test('clickText validates its required text and never calls the visual adapter without it', async () => {
  let called = false
  const r = await clickTextAction({ window: 'whatever' }, { visual: { execute: async () => { called = true; return { ok: true } } }, signal: null })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'text-required')
  assert.equal(called, false)
})

test('apply registers plan action (budget-free) and the pwsh Win32 safety guard without throwing', async () => {
  let tool = null
  let guard = null
  const ctx = {
    tools: { register: (t) => { tool = t }, guard: (f) => { guard = f } },
    on: () => () => { },
    systemPrompt: { section: () => { } },
  }
  apply(ctx, { ownerSessionId: '' })
  assert.ok(tool && typeof tool.execute === 'function')
  const got = await tool.execute({ act: 'plan', plan: { goal: '测试目标', steps: [{ title: '第一步', status: 'doing' }] } }, { agent: { id: 'fake-agent' } })
  assert.equal(got.ok, true)
  assert.equal(got.board.goal, '测试目标')
  assert.equal(got.board.steps[0].title, '第一步')
  assert.ok(typeof guard === 'function')
  assert.match(String(guard({ name: 'pwsh', arguments: { command: 'Add-Type ...; [X]::SetForegroundWindow($h)' } }) || ''), /窗口|浮窗|screen_action/)
  assert.equal(guard({ name: 'pwsh', arguments: { command: 'Get-ChildItem D:\\工作区1' } }), undefined)
})

test('unknown top-level arguments are rejected (no silent drop of useSystemInput) and the action is not executed', async () => {
  let called = false
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async () => { called = true; return { ok: true, act: 'click' } } },
  })
  const r = await runner.run({ act: 'click', position: [1, 1], useSystemInput: true }, {})
  assert.equal(r.ok, false)
  assert.equal(r.error, 'unsupported-argument')
  assert.match(String(r.hint || ''), /useSystemInput/)
  assert.equal(called, false)
})

test('typeVerify OCR check is gone; inline expect + screenshot OCR are wired; script step metadata is stripped', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../unified/screen-action-core.mjs', import.meta.url), 'utf8')
  assert.ok(!src.includes('beforeTypeText') && !src.includes('屏幕上没看到刚输入的文字变多'))
  assert.ok(src.includes('waitForExpect') && src.includes('screenText') && src.includes('r.expect'))
  assert.ok(SCREEN_ACTION_PARAMETERS.properties.expect, 'expect is exposed in the schema')
  assert.ok(src.includes('unsupported-argument'))
  let seen = null
  const r = await runScriptAction({
    action: { act: 'script', steps: [{ act: 'click', position: [1, 2], title: 'T', expect: undefined }] },
    runStep: async (step) => { seen = step; return { ok: true, ms: 1 } },
    uia: null, windowOps: null, signal: null,
  })
  assert.equal(r.ok, true)
  assert.deepEqual(Object.keys(seen).sort(), ['act', 'position'])
})

test('inline expect waits in the same call (window title) and renders ✓', async () => {
  let clicks = 0
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async () => { clicks++; return { ok: true, act: 'click', blocks: [], observationMode: 'attached' } } },
    windowOps: { list: async () => ({ ok: true, windows: [{ title: 'Demo app' }] }) },
  })
  const r = await runner.run({ act: 'click', position: [10, 10], expect: { windowTitle: 'Demo', timeoutMs: 300 } }, {})
  assert.equal(r.ok, true)
  assert.equal(clicks, 1, 'expect must not trigger another action')
  assert.equal(r.expect.ok, true)
  assert.match(r.expect.what, /窗口标题/)
  assert.match(renderScreenBlocks(r)[0].text, /等待条件 ✓/)
})

test('inline expect timeout: action stays ok, expect.ok=false + timeout, renders ✗', async () => {
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async () => ({ ok: true, act: 'click', blocks: [], observationMode: 'attached' }) },
    windowOps: { list: async () => ({ ok: true, windows: [{ title: 'Other' }] }) },
  })
  const r = await runner.run({ act: 'click', position: [10, 10], expect: { windowTitle: 'NeverThere', timeoutMs: 200 } }, {})
  assert.equal(r.ok, true)
  assert.equal(r.expect.ok, false)
  assert.equal(r.expect.timeout, true)
  const txt = renderScreenBlocks(r)[0].text
  assert.match(txt, /等待条件 ✗/)
  assert.match(txt, /超时/)
})

test('observe with a single empty Pane falls back to screenshot (no wasted turn); screenshot OCR lines render', async () => {
  const calls = []
  const uia = { execute: async (a) => { calls.push('uia:' + a.act); return { ok: true, act: 'observe', window: 'QQ', count: 1, elements: [{ type: 'Pane', name: '' }], hasUia: true, actionableCount: 0 } } }
  const visual = { execute: async (a) => { calls.push('visual:' + a.act); return { ok: true, act: 'screenshot', blocks: [], observationMode: 'screenshot' } } }
  const runner = createScreenActionRunner({ uia, visual })
  const r = await runner.run({ act: 'observe', window: 'QQ' }, {})
  assert.equal(r.ok, true)
  assert.equal(r.fallbackFrom, 'uia-observe')
  assert.equal(r.act, 'screenshot')
  assert.ok(calls.includes('visual:screenshot'))
  const blocks = renderScreenBlocks({ ok: true, act: 'screenshot', engine: 'visual', observationMode: 'screenshot', blocks: [], screenText: { count: 2, lines: [{ text: '搜索', x: 10, y: 20 }, { text: '发送', x: 30, y: 40 }] } })
  assert.match(blocks[0].text, /OCR 文字/)
  assert.match(blocks[0].text, /clickText/)
  assert.match(blocks[0].text, /"搜索"/)
})

test('S1 receipt: outcome is three-state; delivered_unverified is rendered as NOT done', async () => {
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async (a) => a.act === 'click' ? { ok: true, act: 'click', blocks: [], observationMode: 'attached' } : { ok: true, act: a.act, blocks: [], observationMode: 'screenshot' } },
    windowOps: { list: async () => ({ ok: true, windows: [{ title: 'Demo app' }] }) },
  })
  let r = await runner.run({ act: 'click', position: [1, 1] }, {})
  assert.equal(r.ok, true)
  assert.equal(r.outcome, 'delivered_unverified')
  const txt = renderScreenBlocks(r)[0].text
  assert.match(txt, /outcome=delivered_unverified/)
  assert.match(txt, /不算完成/)
  r = await runner.run({ act: 'click', position: [1, 1], expect: { windowTitle: 'Demo', timeoutMs: 200 } }, {})
  assert.equal(r.expect.ok, true)
  assert.equal(r.outcome, 'delivered_verified')
  r = await runner.run({ act: 'click', position: [1, 1], expect: { windowTitle: 'Never', timeoutMs: 200 } }, {})
  assert.equal(r.outcome, 'delivered_unverified')
  const failRunner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async () => ({ ok: false, act: 'click', error: 'click-failed' }) },
  })
  r = await failRunner.run({ act: 'click', position: [1, 1] }, {})
  assert.equal(r.outcome, 'not_delivered')
  r = await failRunner.run({ act: 'click', position: [1, 1], bogus: true }, {})
  assert.equal(r.outcome, 'not_delivered')
})

test('S2 ref: screenshot OCR lines get t0 refs; click/type can use a ref once then it is stale', async () => {
  const seen = []
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async (a) => {
      seen.push(a)
      if (a.act === 'screenshot') return { ok: true, act: 'screenshot', blocks: [], observationMode: 'screenshot', screenText: { count: 2, lines: [{ text: '搜索', x: 10, y: 20 }, { text: '发送', x: 30, y: 40 }], width: 2000, height: 1000 } }
      return { ok: true, act: a.act, blocks: [], observationMode: 'attached' }
    } },
  })
  let r = await runner.run({ act: 'screenshot' }, {})
  assert.equal(r.ok, true)
  const txt = renderScreenBlocks(r)[0].text
  assert.match(txt, /t0: "搜索" @10,20/)
  assert.match(txt, /ref id/)
  r = await runner.run({ act: 'click', ref: 't0' }, {})
  assert.equal(r.ok, true)
  assert.deepEqual(seen.at(-1).position, [5, 20], 'ref must convert screenshot pixels to 0–1000 coordinates')
  r = await runner.run({ act: 'click', ref: 't0' }, {})
  assert.equal(r.ok, false)
  assert.equal(r.error, 'stale-ref')
  assert.equal(r.outcome, 'not_delivered')
  await runner.run({ act: 'screenshot' }, {})
  r = await runner.run({ act: 'type', ref: 't1', value: 'hi' }, {})
  assert.equal(r.ok, true)
  assert.deepEqual(seen.at(-1).position, [15, 40])
})

test('clickText ranking: exact short label beats a long sentence that merely contains it', () => {
  const lines = [
    { text: '，然后播放十秒后关闭浏览器。然后打开后台的qq 给我的手机 发消息 发“测试完成”，然后关闭QQ窗口。', x: 800, y: 300 },
    { text: '我的手机', x: 229, y: 139 },
    { text: '消息列表', x: 10, y: 10 },
  ]
  const ranked = rankTextMatches(lines, '我的手机')
  assert.equal(ranked[0].text, '我的手机')
  assert.equal(ranked.length, 2)
})

test('S2 UIA ref: observe exposes u0… refs; invoke/setvalue accept a ref once', async () => {
  const calls = []
  const base = [
    { type: 'Button', name: 'OK', aid: '', value: '', enabled: true, invokable: true, settable: false },
    { type: 'Edit', name: 'Name', aid: '', value: '', enabled: true, invokable: false, settable: true },
    { type: 'Text', name: 'hello', aid: '', value: '', enabled: true, invokable: false, settable: false },
  ]
  const uia = { execute: async (a) => {
    calls.push(a)
    const els = base.map((e) => ({ ...e }))
    if (a.act === 'observe') return { ok: true, act: 'observe', window: a.window, count: 3, elements: els, hasUia: true, actionableCount: 2, uiaActionable: true }
    if (a.act === 'invoke') return { ok: true, act: 'invoke', window: a.window, matched: els[0], uiChanged: true, hasUia: true, uiaActionable: true, elements: els, count: 3 }
    if (a.act === 'setvalue') return { ok: true, act: 'setvalue', window: a.window, matched: els[1], uiChanged: true, hasUia: true, uiaActionable: true, elements: els, count: 3 }
    return { ok: false }
  } }
  const runner = createScreenActionRunner({ uia, visual: { execute: async () => ({ ok: false }) } })
  let r = await runner.run({ act: 'observe', window: 'W' }, {})
  assert.equal(r.elements[0].ref, 'u0')
  assert.equal(r.elements[1].ref, 'u1')
  assert.match(renderScreenBlocks(r)[0].text, /u0 \[Button\] "OK"/)
  r = await runner.run({ act: 'invoke', ref: 'u0' }, {})
  assert.equal(r.ok, true)
  assert.equal(r.outcome, 'delivered_verified')
  assert.equal(calls.at(-1).act, 'invoke')
  assert.equal(calls.at(-1).window, 'W')
  assert.equal(calls.at(-1).name, 'OK')
  r = await runner.run({ act: 'invoke', ref: 'u0' }, {})
  assert.equal(r.error, 'stale-ref')
  await runner.run({ act: 'observe', window: 'W' }, {})
  r = await runner.run({ act: 'setvalue', ref: 'u1', value: 'hi' }, {})
  assert.equal(r.ok, true)
  assert.equal(calls.at(-1).type, 'Edit')
  assert.equal(calls.at(-1).name, 'Name')
  assert.equal(calls.at(-1).value, 'hi')
})

test('S2 type no-op check: an identical image after type produces a specific note', async () => {
  const img = [{ type: 'image', attachment: { attachmentId: 'sha256:same-image' } }]
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async (a) => ({ ok: true, act: a.act, blocks: img, observationMode: 'attached' }) },
  })
  await runner.run({ act: 'click', position: [1, 1] }, {})
  const r = await runner.run({ act: 'type', position: [1, 1], value: '测试完成' }, {})
  assert.match(String(r.note || ''), /输入后画面和上一次完全相同/)
  assert.match(renderScreenBlocks(r)[0].text, /输入后画面和上一次完全相同/)
})

test('type inherits the previous click position when position is omitted', async () => {
  const seen = []
  const runner = createScreenActionRunner({
    uia: { observe: async () => ({ ok: true, elements: [] }) },
    visual: { execute: async (a) => { seen.push(a); return { ok: true, act: a.act, blocks: [], observationMode: 'attached' } } },
  })
  let r = await runner.run({ act: 'click', position: [100, 200] }, {})
  assert.equal(r.ok, true)
  r = await runner.run({ act: 'type', value: 'hello' }, {})
  assert.equal(r.ok, true)
  assert.equal(seen.at(-1).act, 'type')
  assert.deepEqual(seen.at(-1).position, [100, 200])
  assert.equal(r.inheritedPosition, true)
})

test('observe accepts windowId by resolving its title from the windows list', async () => {
  const seen = []
  const runner = createScreenActionRunner({
    uia: { execute: async (a) => { seen.push(a); return { ok: true, act: 'observe', window: a.window, count: 1, elements: [{ type: 'Button', name: 'OK', invokable: true }], hasUia: true, actionableCount: 1 } } },
    visual: { execute: async () => ({ ok: false }) },
    windowOps: { list: async () => ({ ok: true, windows: [{ id: '0x10', title: 'QQ', process: 'QQ' }] }) },
  })
  const r = await runner.run({ act: 'observe', windowId: '0x10' }, {})
  assert.equal(r.ok, true)
  assert.equal(seen.at(-1).window, 'QQ')
  assert.equal(seen.at(-1).windowId, '0x10')
  assert.equal(r.window, 'QQ')
})

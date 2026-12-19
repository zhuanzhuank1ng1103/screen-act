import test from 'node:test'
import assert from 'node:assert/strict'
import { statusPhraseForEvent, createStatusPhraseGate } from '../lib/status-phrases.mjs'

const message = (blocks) => ({ type: 'assistant/message', data: { message: { content: blocks } } })
const call = (name, args) => ({ type: 'tool/call', data: { name, arguments: JSON.stringify(args || {}) } })

test('P1 status phrases: built-in events map to short phrases', () => {
  assert.deepEqual(statusPhraseForEvent({ type: 'turn/start' }), { key: 'thinking', text: '我想想…', priority: 20, kind: 'thinking' })
  assert.equal(statusPhraseForEvent({ type: 'turn/end', data: { reason: { kind: 'completed' } } }).text, '搞定啦')
  assert.equal(statusPhraseForEvent({ type: 'turn/end', data: { reason: { kind: 'aborted' } } }), null, 'user takeover SAY owns aborts')
  assert.equal(statusPhraseForEvent({ type: 'tool/result', data: { message: { isError: true } } }).text, '这一步没成，换个办法…')
  assert.equal(statusPhraseForEvent({ type: 'tool/result', data: { message: { isError: false } } }), null)
})

test('P1 status phrases: tool names and test commands map, self-feedback tools and questions stay quiet', () => {
  assert.equal(statusPhraseForEvent(call('pwsh', { command: 'npm test' })).text, '正在跑测试…')
  assert.equal(statusPhraseForEvent(call('pwsh', { command: 'node --test tests/x.mjs' })).text, '正在跑测试…')
  assert.equal(statusPhraseForEvent(call('pwsh', { command: 'git status' })).text, '跑个命令看看…')
  assert.equal(statusPhraseForEvent(call('create_goal', {})).text, '对一下目标…')
  assert.equal(statusPhraseForEvent(call('todo_write', {})).text, '理一下步骤…')
  assert.equal(statusPhraseForEvent(call('read', {})).text, '查一下线索…')
  assert.equal(statusPhraseForEvent(call('apply_patch', {})).text, '改一下文件…')
  assert.equal(statusPhraseForEvent(call('cua_run_code', {})).text, '操作一下界面…')
  for (const name of ['screen_look', 'screen_hud', 'screen_act_check', 'screen_act_setup', 'ask_user_question']) {
    assert.equal(statusPhraseForEvent(call(name, {})), null, name + ' has its own feedback or is a question')
  }
})

test('P1 status phrases: visible assistant text only; reasoning blocks do not trigger bubbles', () => {
  assert.equal(statusPhraseForEvent(message([{ type: 'reasoning', text: '我发现一个秘密' }])), null)
  assert.equal(statusPhraseForEvent(message([{ type: 'text', text: '根因找到了，是这一处。' }])).text, '有发现啦')
  assert.equal(statusPhraseForEvent(message([{ type: 'text', text: '接下来分三步做。' }])).text, '理一下下一步…')
  assert.equal(statusPhraseForEvent(message([{ type: 'text', text: '这个目标要拆开。' }])).text, '对一下目标…')
  assert.equal(statusPhraseForEvent(message([{ type: 'text', text: '现在在测试这个接口。' }])).text, '正在跑测试…')
})

test('P1 phrase gate: min gap, same-key cooldown, important fast path, dedupe, per-turn cap and reset', () => {
  const g = createStatusPhraseGate({ maxPerTurn: 4 })
  g.startTurn('turn-1')
  const think = { key: 'thinking', text: '我想想…', priority: 20 }
  assert.equal(g.consider(think, 0), true)
  assert.equal(g.consider({ key: 'command', text: '跑个命令看看…', priority: 10 }, 1000), false, 'min gap')
  assert.equal(g.consider({ key: 'command', text: '跑个命令看看…', priority: 10 }, 4500), true)
  assert.equal(g.consider({ key: 'command', text: '跑个命令看看…', priority: 10 }, 10000), false, 'same key cooldown')
  assert.equal(g.consider({ key: 'done', text: '搞定啦', priority: 30 }, 6000), true, 'important can use high-priority gap')
  assert.equal(g.consider({ key: 'finding', text: '有发现啦', priority: 30 }, 7000), false, 'high still needs 1200ms gap')
  assert.equal(g.consider({ key: 'different-key', text: '搞定啦', priority: 30 }, 8000), false, 'same text dedupe')
  g.startTurn('turn-2')
  assert.equal(g.consider(think, 9000), true, 'new turn resets')
  g.startTurn('turn-3')
  assert.equal(g.consider(think, 100000), true)
  assert.equal(g.consider({ key: 'goal', text: '对一下目标…', priority: 15 }, 110000), true)
  assert.equal(g.consider({ key: 'plan', text: '理一下下一步…', priority: 10 }, 120000), true)
  assert.equal(g.consider({ key: 'plan-step', text: '理一下步骤…', priority: 10 }, 130000), true)
  assert.equal(g.consider({ key: 'done', text: '搞定啦', priority: 30 }, 140000), false, 'max per turn')
})

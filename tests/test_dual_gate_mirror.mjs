import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, __overlayTest } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'

/** Fake ctx/host: enough for apply() and the gate hooks; no real DSH or overlay process. */
function makeCtx() {
  const handlers = new Map()
  const cleanups = []
  const tools = new Map()
  const services = { sessionController: { state: async () => ({ running: false, queue: [] }), cancel: async () => true, list: async () => ({ items: [] }) } }
  const ctx = {
    on(name, fn) { const arr = handlers.get(name) || []; arr.push(fn); handlers.set(name, arr); return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) } },
    effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(name) { return services[name] },
  }
  return { ctx, handlers, cleanups, services, tools }
}

function fakeOverlay() {
  const sent = []
  __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: (line) => { sent.push(line); return true }, stop: async () => true })
  return sent
}

function lastDrawerState(sent) {
  for (let i = sent.length - 1; i >= 0; i--) {
    if (sent[i].startsWith('CHATJSON ')) {
      try { return JSON.parse(Buffer.from(sent[i].slice(8), 'base64').toString('utf8')) } catch { }
    }
  }
  return null
}

function sendAction(action) {
  __overlayTest.handleOverlayEvent('CHAT_ACTION ' + Buffer.from(JSON.stringify(action)).toString('base64'), null)
}

const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms))

function nativePending(req, holder) {
  holder.aborted = false
  return () => {
    holder.signal = req.signal
    return new Promise((resolve, reject) => {
      holder.resolve = resolve
      req.signal.addEventListener('abort', () => {
        holder.aborted = true
        const e = new Error('native approval aborted'); e.name = 'AbortError'
        reject(e)
      }, { once: true })
    })
  }
}

function fakeQuestion() {
  return {
    id: 'q1', question: '选一个', options: [{ label: 'A' }, { label: 'B' }],
  }
}

function fakeCuaAuth() {
  return {
    id: 'cua-app-access', question: 'Allow computer use to access DemoApp?',
    detail: 'Read and control DemoApp for this session.',
    options: [{ label: 'Allow for this session' }, { label: 'Deny' }],
    intent: {
      kind: 'approval', approve: 'Allow for this session', reject: 'Deny',
      display: { question: { en: 'Allow DemoApp?', zh: '允许操作 DemoApp 吗？' }, detail: { en: 'Read and control.' }, approve: { en: 'Allow', zh: '允许本次' } },
    },
  }
}

async function boot() {
  const h = makeCtx()
  const sent = fakeOverlay()
  apply(h.ctx, { ownerSessionId: 's-test', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  __overlayTest.handleOverlayEvent('DRAWER_OPEN 1', null)
  await tick(5)
  return { h, sent, done: () => { for (const c of h.cleanups) { try { c() } catch { } } __setOverlaySessionForTest(null) } }
}

test('P4 approval: native first settles and clears the overlay card', async () => {
  const { h, sent, done } = await boot()
  try {
    const orig = new AbortController()
    const req = { agent: { id: 's-test' }, toolName: 'pwsh', displayReason: '需要在工作区外写文件', signal: orig.signal }
    const holder = {}
    const handler = h.handlers.get('approval/request')[0]
    const out = handler(req, nativePending(req, holder))
    assert.ok(holder.signal && holder.signal !== orig.signal, 'native receives a derived signal, not the caller signal')
    await tick()
    const st = lastDrawerState(sent)
    assert.equal(st.approval.toolName, 'pwsh')
    assert.match(st.approval.text, /工作区外/)
    holder.resolve('rejected')
    assert.equal(await out, 'rejected', 'native outcome passes straight through')
    assert.equal(holder.aborted, false, 'native win must not abort its own request')
    await tick()
    assert.equal(lastDrawerState(sent).approval, null, 'overlay card is cleared when native answers')
  } finally { done() }
})

test('P4 approval: overlay first resolves caller and aborts only native UI signal', async () => {
  const { h, sent, done } = await boot()
  try {
    const orig = new AbortController()
    const req = { agent: { id: 's-test' }, toolName: 'pwsh', displayReason: '确认后继续', signal: orig.signal }
    const holder = {}
    const handler = h.handlers.get('approval/request')[0]
    const out = handler(req, nativePending(req, holder))
    await tick()
    const st = lastDrawerState(sent)
    sendAction({ type: 'approval-answer', id: st.approval.id, outcome: 'allowed-once' })
    assert.equal(await out, 'allowed-once', 'overlay outcome wins the shared request')
    assert.equal(holder.aborted, true, 'native pending is aborted so its card disappears')
    assert.equal(orig.signal.aborted, false, 'the caller/tool signal is not aborted by an overlay answer')
    await tick()
    assert.equal(lastDrawerState(sent).approval, null)
  } finally { done() }
})

test('P4 approval: original signal abort mirrors to native derived signal and resolves cancelled', async () => {
  const { h, sent, done } = await boot()
  try {
    const orig = new AbortController()
    const req = { agent: { id: 's-test' }, toolName: 'pwsh', displayReason: '取消测试', signal: orig.signal }
    const holder = {}
    const pin = h.handlers.get('approval/request')[0](req, nativePending(req, holder))
    await tick()
    orig.abort()
    assert.equal(await pin, 'cancelled')
    assert.equal(holder.aborted, true, 'cancellation reaches the derived native signal too')
    await tick()
    assert.equal(lastDrawerState(sent).approval, null)
  } finally { done() }
})

test('P4 question: both native and overlay can win; overlay abort only the native mirror', async () => {
  for (const winner of ['overlay', 'native']) {
    const { h, sent, done } = await boot()
    try {
      const orig = new AbortController()
      const req = { agent: { id: 's-test' }, questions: [fakeQuestion()], signal: orig.signal }
      const holder = {}
      const pin = h.handlers.get('user-questions/request')[0](req, nativePending(req, holder))
      await tick()
      const st = lastDrawerState(sent)
      assert.equal(st.question.questions[0].question, '选一个')
      assert.equal(holder.signal === orig.signal, false, 'native sees a derived abort signal')
      if (winner === 'overlay') {
        sendAction({ type: 'question-answer', id: st.question.id, answers: [{ id: 'q1', selected: ['A'] }] })
        assert.deepEqual(await pin, { answers: [{ id: 'q1', selected: ['A'] }] })
        assert.equal(holder.aborted, true)
        assert.equal(orig.signal.aborted, false)
      } else {
        holder.resolve({ answers: [{ id: 'q1', selected: ['B'] }] })
        assert.deepEqual(await pin, { answers: [{ id: 'q1', selected: ['B'] }] })
        assert.equal(holder.aborted, false)
      }
      await tick()
      assert.equal(lastDrawerState(sent).question, null, winner + ': overlay card clears')
    } finally { done() }
  }
})

test('P4 CUA auth: authNotice is actionable with actual approve/reject labels, uses the same question request', async () => {
  const { h, sent, done } = await boot()
  try {
    const orig = new AbortController()
    const req = { agent: { id: 's-test' }, questions: [fakeCuaAuth()], signal: orig.signal }
    const holder = {}
    const pin = h.handlers.get('user-questions/request')[0](req, nativePending(req, holder))
    await tick()
    const st = lastDrawerState(sent)
    assert.equal(st.question, null, 'auth uses the dedicated auth card, not a generic question card')
    const a = st.authNotice
    assert.equal(a.title, '允许操作 DemoApp 吗？')
    assert.equal(a.approve, 'Allow for this session')
    assert.equal(a.reject, 'Deny')
    assert.equal(a.approveText, '允许本次')
    assert.equal(a.questionId, 'cua-app-access')
    assert.ok(a.id && a.id !== 'cua-app-access')
    sendAction({ type: 'question-answer', id: a.id, answers: [{ id: a.questionId, selected: [a.approve] }] })
    assert.deepEqual(await pin, { answers: [{ id: 'cua-app-access', selected: ['Allow for this session'] }] })
    assert.equal(holder.aborted, true, 'native cua authorization card is dismissed after overlay allow')
    await tick()
    assert.equal(lastDrawerState(sent).authNotice, null)
  } finally { done() }
})

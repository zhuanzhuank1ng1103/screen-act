import test from 'node:test'
import assert from 'node:assert/strict'
import { createCuriousLead, CURIOUS_LEAD_MS } from '../lib/curious-lead.mjs'
import { apply } from '../index.js'
import { __setOverlaySessionForTest } from '../lib/overlay.mjs'

function fakeClock() {
  let now = 0
  let nextId = 1
  const jobs = new Map()
  return {
    pending() { return jobs.size },
    setTimer(fn, ms) {
      const id = nextId++
      jobs.set(id, { at: now + ms, fn })
      return id
    },
    clearTimer(id) { jobs.delete(id) },
    advance(ms) {
      const target = now + ms
      for (;;) {
        let dueId = 0
        let due = null
        for (const [id, job] of jobs) {
          if (job.at <= target && (!due || job.at < due.at)) { dueId = id; due = job }
        }
        if (!due) break
        jobs.delete(dueId)
        now = due.at
        due.fn()
      }
      now = target
    },
  }
}

function harness() {
  const clock = fakeClock()
  const sent = []
  const lead = createCuriousLead({
    setMood: (mood) => { sent.push(mood); return true },
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  return { clock, sent, lead }
}

test('curious lead: new message shows curious for exactly 2s, then thinking stays for the rest of the turn', () => {
  assert.equal(CURIOUS_LEAD_MS, 2000)
  const { clock, sent, lead } = harness()

  lead.turnStart()
  assert.deepEqual(sent, ['thinking'], 'turn/start still enters thinking immediately when no message has arrived')
  lead.userMessage({ thanks: false })
  assert.deepEqual(sent, ['thinking', 'curious'], 'the first user message replaces thinking with curious')

  clock.advance(1999)
  assert.deepEqual(sent, ['thinking', 'curious'], 'curious must still be showing at 1.999s')
  clock.advance(1)
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking'], 'thinking resumes exactly at 2.000s')

  clock.advance(30000)
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking'], 'thinking is persistent; no timer takes it back to neutral')
})

test('curious lead: once per turn; later messages cannot restart or cut short thinking', () => {
  const { clock, sent, lead } = harness()
  lead.turnStart()
  lead.userMessage({ thanks: false })
  clock.advance(2000)
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking'])

  assert.equal(lead.userMessage({ thanks: false }), false)
  assert.equal(lead.userMessage({ thanks: false }), false)
  clock.advance(10000)
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking'], 'follow-up messages in the same turn stay on thinking')

  lead.turnEnd()
  lead.turnStart()
  lead.userMessage({ thanks: false })
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking', 'thinking', 'curious'], 'a new turn may show curious again')
})

test('curious lead: a thanks/praise message gets no curious, even if another message follows in the same turn', () => {
  const { clock, sent, lead } = harness()
  lead.turnStart()
  lead.userMessage({ thanks: true })
  assert.deepEqual(sent, ['thinking'])
  clock.advance(5000)
  assert.deepEqual(sent, ['thinking'])

  lead.userMessage({ thanks: false })
  clock.advance(5000)
  assert.deepEqual(sent, ['thinking'], 'the first message already consumed this turn’s curious slot')
})

test('curious lead: turn/end and other moods cancel the pending thinking switch', () => {
  const { clock, sent, lead } = harness()
  lead.turnStart()
  lead.userMessage({ thanks: false })
  clock.advance(1500)
  lead.turnEnd()
  assert.equal(clock.pending(), 0, 'turn/end clears the 2s timer')
  clock.advance(10000)
  assert.deepEqual(sent, ['thinking', 'curious'], 'the stale timer must not send thinking after the turn ended')

  // Any other mood goes through cancelPending() in setCompanionMood too.
  lead.turnStart()
  lead.userMessage({ thanks: false })
  clock.advance(500)
  lead.cancelPending()
  clock.advance(5000)
  assert.deepEqual(sent, ['thinking', 'curious', 'thinking', 'curious'], 'cancelPending leaves the replacement mood in charge')
})

test('curious lead: late turn/start and running poll cannot pre-empt the 2s curious window; reversed order is safe', () => {
  const { clock, sent, lead } = harness()
  lead.turnStart()
  lead.userMessage({ thanks: false })
  lead.ensureThinking()
  assert.deepEqual(sent, ['thinking', 'curious'], 'poll status must not cut curious short')

  lead.turnEnd()
  lead.userMessage({ thanks: false })
  assert.deepEqual(sent, ['thinking', 'curious', 'curious'], 'message-first order starts curious immediately')
  assert.equal(lead.turnStart(), false, 'late turn/start sees the message already handled and does not override curious')
  assert.deepEqual(sent, ['thinking', 'curious', 'curious'])
  clock.advance(2000)
  assert.deepEqual(sent, ['thinking', 'curious', 'curious', 'thinking'])
})

test('curious lead: failed curious send does not leave a phantom timer', () => {
  const clock = fakeClock()
  const sent = []
  let ok = false
  const lead = createCuriousLead({
    setMood: (mood) => { sent.push(mood); return mood === 'thinking' || ok },
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })
  lead.turnStart()
  assert.equal(lead.userMessage({ thanks: false }), false)
  assert.equal(clock.pending(), 0)
  clock.advance(5000)
  assert.deepEqual(sent, ['thinking', 'curious'])
})

test('host wiring: real turn/start + user/message events produce thinking → curious 2s → persistent thinking', async () => {
  const sent = []
  const handlers = new Map()
  const cleanups = []
  const tools = new Map()
  const services = { sessionController: { state: async () => ({ running: false, queue: [] }), events: async () => ({ records: [] }), cancel: async () => true, list: async () => ({ items: [] }) } }
  const ctx = {
    on(name, fn) { const arr = handlers.get(name) || []; arr.push(fn); handlers.set(name, arr); return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) } },
    effect(fn) { const ret = fn(); if (typeof ret === 'function') cleanups.push(ret) },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } },
    get(name) { return services[name] },
  }
  __setOverlaySessionForTest({ alive: () => true, pid: 424242, send: (line) => { sent.push(line); return true }, stop: async () => true })
  const h = { handlers, cleanups }
  apply(ctx, { ownerSessionId: 's-curious-e2e', autoStart: false, voiceEnabled: false, takeoverGuard: true })
  try {
    const se = handlers.get('session/event')[0]
    const event = (type, data) => se({ id: 's-curious-e2e' }, { type, data, time: Date.now() })
    const moods = () => sent.filter((x) => x.startsWith('MOOD '))
    sent.length = 0
    event('turn/start', { turn: 1 })
    event('user/message', { content: [{ type: 'text', text: '帮我看看这个' }] })
    assert.deepEqual(moods(), ['MOOD thinking', 'MOOD curious'], 'the real event order shows curious after turn/start')
    await new Promise((resolve) => setTimeout(resolve, 2050))
    assert.deepEqual(moods(), ['MOOD thinking', 'MOOD curious', 'MOOD thinking'], 'after 2s thinking comes back and stays')
    event('user/message', { content: [{ type: 'text', text: '还有这个也看一下' }] })
    assert.equal(moods().filter((x) => x === 'MOOD curious').length, 1, 'a follow-up message in the same turn does not restart curious')
  } finally {
    for (const c of cleanups) { try { c() } catch { } }
    __setOverlaySessionForTest(null)
  }
})

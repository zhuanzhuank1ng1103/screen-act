import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../lib/overlay/assets/drawer.css', import.meta.url), 'utf8')
const js = readFileSync(new URL('../lib/overlay/assets/drawer.js', import.meta.url), 'utf8')
const html = readFileSync(new URL('../lib/overlay/assets/drawer.html', import.meta.url), 'utf8')

test('P9 scrollbar: all drawer scroll areas use theme variables, not default light track', () => {
  assert.equal(/#panel \* \{[^}]*scrollbar-width/.test(css), false, '标准 scrollbar-width 会让 Chromium 忽略 ::-webkit-scrollbar')
  assert.equal(css.includes('scrollbar-color:'), false)
  assert.match(css, /#panel \*::-webkit-scrollbar-thumb \{ background: var\(--line\)/)
  assert.match(css, /#panel \*::-webkit-scrollbar \{ width: 6px; height: 6px; background: transparent;/)
  assert.match(css, /#panel \*::-webkit-scrollbar-track \{ background: transparent; border: 0;/)
  assert.match(css, /#panel \*::-webkit-scrollbar-button \{ display: none;/)
  assert.match(css, /body\[data-theme="light"\]/)
  assert.match(css, /body\[data-theme="dark"\]/)
})

test('P9 queue collapse: toggle exists and is kept per drawer state', () => {
  assert.match(js, /let queueCollapsed = false/)
  assert.match(js, /queueCollapsed \? '展开' : '收起'/)
  assert.match(js, /aria-expanded/)
  assert.match(js, /queueCollapsed = !queueCollapsed; renderQueueCard\(true\)/)
  assert.match(css, /\.queue-card\.is-collapsed \.gate-top/)
})

test('P9 card dismiss: question, approval and auth close locally without answering', () => {
  for (const marker of ['dismissedQuestionId', 'dismissedApprovalId', 'dismissedAuthKey']) {
    assert.ok(js.includes(marker), marker + ' missing')
  }
  assert.equal((js.match(/gateDismissButton\(/g) || []).length >= 4, true)
  assert.match(html, /id="questionCard"/)
  assert.match(html, /id="approvalCard"/)
  assert.match(html, /id="authNotice"/)
  assert.equal(js.includes("dismissedAuthKey = key; renderAuthNotice(true)"), true)
  assert.equal(js.includes("dismissedApprovalId = a.id; renderApprovalCard(true)"), true)
  assert.equal(js.includes("dismissedQuestionId = questionUi.id"), true)
})

test('P9b DRAWERBG: host 每次都发，overlay 同步 DefaultBackgroundColor', () => {
  const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const overlay = readFileSync(new URL('../lib/overlay/Overlay.cs', import.meta.url), 'utf8')
  assert.equal(index.includes("if (drawerBg !== lastDrawerBgSent)"), false)
  assert.equal(index.includes("sendOverlay('DRAWERBG ' + drawerBg)"), true)
  assert.equal(overlay.includes('case "DRAWERBG":'), true)
  assert.equal(overlay.includes('drawerWeb.DefaultBackgroundColor'), true)
  assert.equal(overlay.includes('dw.DefaultBackgroundColor = bg'), true)
})

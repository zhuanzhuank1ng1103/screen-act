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

test('A1 drawer contrast: on-accent / danger-ink / ok-ink / warn-ink / faint ≥ 4.5:1 in both themes', () => {
  const themes = {}
  for (const m of css.matchAll(/body\[data-theme="(light|dark)"\]\s*\{([^}]*)\}/g)) {
    if (!themes[m[1]]) themes[m[1]] = Object.fromEntries([...m[2].matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((x) => [x[1], x[2]]))
  }
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const contrast = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
  for (const theme of ['light', 'dark']) {
    const t = themes[theme]
    assert.ok(t, theme + ' theme vars missing')
    for (const pair of [['--on-accent', '--accent'], ['--danger-ink', '--bg'], ['--danger-ink', '--card'], ['--ok-ink', '--bg'], ['--ok-ink', '--card'], ['--warn-ink', '--bg'], ['--warn-ink', '--card'], ['--faint', '--bg'], ['--faint', '--card']]) {
      const ratio = contrast(t[pair[0]], t[pair[1]])
      assert.ok(ratio >= 4.5, `${theme}: ${pair[0]} on ${pair[1]} = ${ratio.toFixed(2)} < 4.5`)
    }
  }
  for (const m of css.matchAll(/\.gate-primary\s*\{([^}]*)\}/g)) {
    assert.equal(/color:\s*#fff\b/.test(m[1]), false, 'gate-primary 不能用白字压在 accent 上')
  }
  assert.match(css, /\.gate-primary\s*\{[^}]*color:\s*var\(--on-accent\)/)
  assert.match(css, /\.q-error\s*\{[^}]*color:\s*var\(--danger-ink\)/)
  assert.match(css, /\.q-option\.selected \.q-mark\s*\{[^}]*color:\s*var\(--on-accent\)/)
})

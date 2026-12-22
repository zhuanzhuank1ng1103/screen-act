import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { voiceSpeakableText } from '../lib/voice-speak-text.mjs'

test('spoken reply drops Markdown/code blocks and caps long answers', () => {
  const s = voiceSpeakableText('# 标题\n\n**重点** 是 [文档](https://example.com)。\n```js\nconsole.log(1)\n```\n`inline` 也可以。\n| A | B |\n|---|---|\n| 1 | 2 |')
  assert.ok(s.includes('标题') && s.includes('重点') && s.includes('文档'))
  assert.ok(s.includes('有一段代码，打开悬浮窗可以看'))
  assert.ok(!s.includes('```') && !s.includes('https://') && !s.includes('|'))
  const long = voiceSpeakableText('第一句。'.repeat(500), { maxChars: 120 })
  assert.ok(long.endsWith('后面还有内容，完整版在悬浮窗里。'))
  assert.ok(long.length < 200)
  assert.ok(voiceSpeakableText('```\nonly code\n```').includes('悬浮窗'))
})

test('speakVoiceNow uses the sanitized copy and test routes exist', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(idx.includes('const spoken = voiceSpeakableText(raw)'))
  assert.ok(idx.includes('tts.resolve({ text: spoken.slice(0, 4000) })'))
  assert.ok(idx.includes("'/screen-act/voice-test-listen'"))
  assert.ok(idx.includes("'/screen-act/voice-test-speak'"))
})

test('E voice-answering was removed per user decision: only bubble reminder points to the floating window', () => {
  const idx = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(!idx.includes('tryVoiceGateAnswer') && !idx.includes('voicePendingAnswer'), 'no voice-answer state')
  assert.ok(!idx.includes('voice-answers.mjs'), 'no voice-answer module import')
  assert.ok(idx.includes('要你选一下，在悬浮窗里点吧～') && idx.includes('要你同意一下，在悬浮窗里点吧～'), 'reminder bubble text')
  assert.ok(idx.includes('现在有提问/审批等你点，先在悬浮窗里选好再继续语音吧'), 'voice input is refused while a gate is open')
  const state = readFileSync(new URL('../lib/voice-state.mjs', import.meta.url), 'utf8')
  assert.ok(!state.includes('voiceCommandOf'), 'voice commands (退下吧/停) removed')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { Config } from '../index.js'

test('Config: 每个字段都有定义且都有默认值', () => {
  const d = Config.dict
  const keys = Object.keys(d)
  assert.ok(keys.length >= 30, 'Config 字段数异常: ' + keys.length)
  const bad = keys.filter((k) => { const f = d[k]; return !f || !f.type || !f.meta || f.meta.default === undefined })
  assert.deepEqual(bad, [], '这些字段缺定义或默认值: ' + bad.join(', '))
})

test('Config: 关键字段仍在（voiceEnabled 默认 false / companionScale 默认 1）', () => {
  assert.equal(Config.dict.voiceEnabled.meta.default, false)
  assert.equal(Config.dict.companionScale.meta.default, 1)
  assert.ok(Config.dict.pawStyle && Config.dict.lookGlow && Config.dict.lookGlowTheme)
})

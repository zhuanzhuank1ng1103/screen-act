import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Config } from '../index.js'

test('Config: 每个字段都有定义且都有默认值', () => {
  const d = Config.dict
  const keys = Object.keys(d)
  assert.ok(keys.length >= 30, 'Config 字段数异常: ' + keys.length)
  const bad = keys.filter((k) => { const f = d[k]; return !f || !f.type || !f.meta || f.meta.default === undefined })
  assert.deepEqual(bad, [], '这些字段缺定义或默认值: ' + bad.join(', '))
})

test('Config: 关键字段仍在（voiceEnabled 默认 false / companionScale 默认 1.2 / companionShape 默认 doll_red）', () => {
  assert.equal(Config.dict.voiceEnabled.meta.default, false)
  assert.equal(Config.dict.companionScale.meta.default, 1.2)
  assert.equal(Config.dict.companionShape.meta.default, 'doll_red')
  assert.equal(Config.dict.trayStatus.meta.default, false, '托盘通知新用户默认关闭')
  assert.ok(Config.dict.lookGlow && Config.dict.lookGlowTheme)
  assert.equal('pawStyle' in Config.dict, false, '猫爪提示已清退，不再保留配置字段')
})

test('P6 copy: 设置文案不再用旧“看屏光/薄荷青”，开关走统一滑块类', () => {
  const settings = readFileSync(new URL('../client.src/40-settings.js', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../client.src/30-styles.js', import.meta.url), 'utf8')
  const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  assert.equal(settings.includes('看屏光'), false)
  assert.equal(settings.includes('看屏反馈方式'), false)
  assert.equal(settings.includes('薄荷青'), false)
  assert.equal(styles.includes('appearance:none'), true)
  assert.equal(settings.includes("value.trayStatus === true"), true)
  assert.equal(zh.meta.description.includes('screen-act unified'), true, 'intro should mention screen-act unified')
  assert.equal(zh.meta.description.includes('新手'), true, 'intro should carry the beginner tutorial')
  assert.equal(/0\.\d+\.\d+|版本流水/.test(zh.meta.description), false)
})

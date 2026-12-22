import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = readFileSync(join(root, 'client.src', '25-voice-kws-text.js'), 'utf8')
const voiceKwsStatusText = new Function(src + '\n;return voiceKwsStatusText')()

test('voiceKwsStatusText: 读取失败 / 加载中', () => {
  assert.equal(voiceKwsStatusText(null, 'boom'), '语音组件状态读取失败：boom')
  assert.equal(voiceKwsStatusText(null, ''), '语音组件状态读取中…')
})

test('voiceKwsStatusText: 下载中优先于已安装，并显示百分比', () => {
  assert.equal(voiceKwsStatusText({ installed: true, downloading: true, percent: 42 }), '语音组件：正在下载… 42%')
  assert.equal(voiceKwsStatusText({ installed: true, downloading: true, percent: -1 }), '语音组件：正在下载…')
  assert.equal(voiceKwsStatusText({ installed: true, downloading: true, percent: 0 }), '语音组件：正在下载… 0%')
})

test('voiceKwsStatusText: 已安装（内置 / 目录）+ 上次下载失败', () => {
  assert.equal(voiceKwsStatusText({ installed: true, version: '1', bundled: true }, ''), '语音组件：已安装（v1） · 内置')
  assert.equal(voiceKwsStatusText({ installed: true, version: '1', bundled: false, dir: 'C:\\x' }, ''), '语音组件：已安装（v1） · C:\\x')
  assert.equal(voiceKwsStatusText({ installed: true, version: '1', bundled: true, lastError: '联网失败' }, ''),
    '语音组件：已安装（v1） · 内置 · 上次下载失败：联网失败')
})

test('voiceKwsStatusText: 未安装（上次失败 / 默认）', () => {
  assert.equal(voiceKwsStatusText({ installed: false, lastError: 'HTTP 404' }, ''), '语音组件：未安装 · 上次失败：HTTP 404')
  assert.equal(voiceKwsStatusText({ installed: false }, ''), '语音组件：未找到（组件随安装包附带，请重新安装或更新 screen-act）')
})

test('设置页不再有语音组件下载按钮', () => {
  const settings = readFileSync(join(root, 'client.src', '40-settings.js'), 'utf8')
  assert.ok(!settings.includes('redownloadVoiceKws'), 'no download callback')
  assert.ok(!settings.includes('下载语音组件'), 'no download button')
  assert.ok(!settings.includes('重新下载语音组件'), 'no redownload button')
})

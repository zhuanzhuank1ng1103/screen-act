import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

test('client.src 按文件名拼回 == client.js（逐字节）', () => {
  const dir = join(root, 'client.src')
  const parts = readdirSync(dir).filter((n) => n.endsWith('.js')).sort()
  assert.ok(parts.length >= 5, 'client.src 应有 5 个部件')
  const built = parts.map((n) => readFileSync(join(dir, n), 'utf8').replace(/\r\n/g, '\n')).join('\n')
  const actual = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(built, actual, 'client.js 与 client.src 不一致 —— 改了 client.src 请跑 npm run build:client')
})

test('P10 设置预览: 旧 CSS 流光已删，改用官方公式 Canvas 组件 + 正确速度文案', () => {
  const styles = readFileSync(join(root, 'client.src', '30-styles.js'), 'utf8')
  const settings = readFileSync(join(root, 'client.src', '40-settings.js'), 'utf8')
  const preview = readFileSync(join(root, 'client.src', '35-glow-preview.js'), 'utf8')
  assert.equal(styles.includes('sa-glow-cycle'), false)
  assert.equal(styles.includes('.sa-glowframe>.sa-glow-canvas'), true)
  assert.equal(preview.includes('saGBorderPixel'), true)
  assert.equal(settings.includes('GlowPreviewCanvas'), true)
  assert.equal(settings.includes('亮起时展开的快慢'), true)
  assert.equal(settings.includes('流光绕屏一圈的时间'), false)
})

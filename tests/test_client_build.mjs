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
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  let built = parts.map((n) => readFileSync(join(dir, n), 'utf8').replace(/\r\n/g, '\n')).join('\n')
  if (pkg.name && pkg.name !== '@local/screen-act') built = built.replaceAll("'@local/screen-act'", "'" + pkg.name + "'")
  const actual = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(built, actual, 'client.js 与 client.src 不一致 —— 改了 client.src 请跑 npm run build:client')
})

test('client 注册 id == package name（npm 包必须是 dsh-screen-act，不是 @local）', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const client = readFileSync(join(root, 'client.js'), 'utf8')
  assert.ok(client.startsWith("window.__ModuleLoader__.load({\n  id: '" + pkg.name + "',"), 'client.js 的 __ModuleLoader__.load id 必须等于 package.json name')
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

test('P13 设置预览性能: 跳过离边 >56*th+2 的深内部像素', () => {
  const preview = readFileSync(join(root, 'client.src', '35-glow-preview.js'), 'utf8')
  assert.equal(preview.includes('const maxDepth = 56 * th + 2'), true)
  assert.equal(preview.includes('if (Math.min(x, w - x, dy) > maxDepth) continue'), true)
})

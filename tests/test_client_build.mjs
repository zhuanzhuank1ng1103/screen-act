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
  built = built.replaceAll('__SCREEN_ACT_VERSION__', pkg.version)
  const actual = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(built, actual, 'client.js 与 client.src 不一致 —— 改了 client.src 请跑 npm run build:client')
})

test('client 注册 id == package name（npm 包必须是 dsh-screen-act，不是 @local）', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  // Windows CI checkout 可能是 CRLF；上一支断言已经归一化，这条也要一致，否则 id 对也可能误红。
  const client = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')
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

test('版本号单一来源：设置页底部版本由 build-client 从 package.json 注入', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const head = readFileSync(join(root, 'client.src', '00-head.js'), 'utf8')
  const settings = readFileSync(join(root, 'client.src', '40-settings.js'), 'utf8')
  const client = readFileSync(join(root, 'client.js'), 'utf8')
  assert.ok(head.includes("__SCREEN_ACT_VERSION__"), '00-head.js 应提供构建占位符')
  assert.ok(settings.includes("'screen-act ' + SCREEN_ACT_VERSION + ' · 设置立即保存并生效'"), 'footer 应引用 SCREEN_ACT_VERSION 常量')
  assert.equal(/screen-act \d+\.\d+\.\d+ · 设置立即保存并生效/.test(settings), false, 'footer 不应写死版本号')
  assert.equal(client.includes('__SCREEN_ACT_VERSION__'), false, '构建产物里不应残留占位符')
  const built = client.match(/const SCREEN_ACT_VERSION = '([^']+)'/)
  assert.ok(built, '构建产物里应有注入后的 SCREEN_ACT_VERSION')
  assert.equal(built[1], pkg.version, '构建注入的版本必须等于 package.json 的版本')
  assert.ok(client.includes("'screen-act ' + SCREEN_ACT_VERSION + ' · 设置立即保存并生效'"), 'footer 必须使用注入的版本')
})

test('A2 配色卡选中态走 DSH brand token（不再硬编码墨绿）', () => {
  const styles = readFileSync(join(root, 'client.src', '30-styles.js'), 'utf8')
  assert.equal(/#4d7a58|#3f6b52|rgba\(47,87,64/.test(styles), false, '配色卡不应再出现硬编码墨绿')
  assert.match(styles, /\.sa-swatch\.active\{[^}]*border-color:var\(--dsw-alias-brand-primary\)/)
  assert.match(styles, /\.sa-swatch:focus-visible\{outline-color:var\(--dsw-alias-brand-primary\)\}/)
})

// 刷新设置页里「猫团」的 6 套配色缩略图（用最新的 companion-cat-neutral.svg 重生成）
// 由旧的 10-palette 时代脚本升级：只写当前 6 个 COMPANION_PALETTES 的 v2 色，写回 client.src/10-previews.js。
import fs from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const previewFile = join(root, 'client.src', '10-previews.js')
let src = fs.readFileSync(previewFile, 'utf8')
const marker = 'const COMPANION_PREVIEWS = '
const i = src.indexOf(marker)
if (i < 0) throw new Error('no COMPANION_PREVIEWS marker')
const start = i + marker.length
let depth = 0, q = false, esc = false, end = -1
for (let k = start; k < src.length; k++) {
  const c = src[k]
  if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = false }
  else if (c === '"') q = true
  else if (c === '{') depth++
  else if (c === '}') { depth--; if (depth === 0) { end = k + 1; break } }
}
if (end < 0) throw new Error('bad COMPANION_PREVIEWS object')
const obj = JSON.parse(src.slice(start, end))

// 当前 COMPANION_PALETTES 的 v2 色（与 client.src/00-head.js 对齐）
const pal = {
  original: '#FFF9EF',
  lavender: '#DED6FF',
  sakura: '#FFD8E3',
  cloud: '#FFF9EF',
  mint: '#CDEFE2',
  cocoa: '#E7D2C2',
}
const svg = fs.readFileSync(join(root, 'lib', 'overlay', 'assets', 'companion-cat-neutral.svg'), 'utf8')
if (!svg.toUpperCase().includes('#FFF9EF')) throw new Error('cat base color #FFF9EF not found')
obj.cat = {}
for (const [key, color] of Object.entries(pal)) {
  const s = svg.split('#FFF9EF').join(color)
  const buf = await sharp(Buffer.from(s), { density: 144 }).resize(128, 128).png().toBuffer()
  obj.cat[key] = 'data:image/png;base64,' + buf.toString('base64')
  console.log('cat preview', key, buf.length)
}
src = src.slice(0, start) + JSON.stringify(obj) + src.slice(end)
fs.writeFileSync(previewFile, src)
console.log('cat previews refreshed in client.src/10-previews.js')

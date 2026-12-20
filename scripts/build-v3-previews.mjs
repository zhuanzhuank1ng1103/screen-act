// 为 V3 三只生成 COMPANION_PREVIEWS 的 6 套配色缩略图（沿用 v2 preview 的 base 替换法）
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire('D:/工作区1/plugins/screen-act/package.json')
const sharp = require('sharp')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const previewFile = join(root, 'client.src', '10-previews.js')
let src = readFileSync(previewFile, 'utf8')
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
if (end < 0) throw new Error('bad COMPANION_PREVIEWS json')
const obj = JSON.parse(src.slice(start, end))
const pal = { original: '#FFF9EF', lavender: '#DED6FF', sakura: '#FFD8E3', cloud: '#FFF9EF', mint: '#CDEFE2', cocoa: '#E7D2C2' }
for (const shape of ['sheep', 'hamster', 'sloth']) {
  const svg = readFileSync(join(root, 'lib', 'overlay', 'assets', `companion-${shape}-neutral.svg`), 'utf8')
  obj[shape] = {}
  for (const [key, color] of Object.entries(pal)) {
    const s = svg.split('#FFF9EF').join(color)
    const buf = await sharp(Buffer.from(s), { density: 144 }).resize(128, 128).png().toBuffer()
    obj[shape][key] = 'data:image/png;base64,' + buf.toString('base64')
  }
  console.log(shape, Object.keys(obj[shape]).join(','))
}
src = src.slice(0, start) + JSON.stringify(obj) + src.slice(end)
writeFileSync(previewFile, src)
console.log('previews updated')

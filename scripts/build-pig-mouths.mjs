// 猪团补嘴：v0.62 的猪团重画只给 happy/grateful/thinking/surprised 加了嘴，
// neutral / sleepy / curious / shy 以及由 neutral、curious 派生的 blink、idle、long、drag、wing 帧都没嘴。
// 这里给缺失的帧统一补上与其他平静表情一致的小嘴，并重新栅格化对应 PNG。
// 只修改缺嘴的帧；已有嘴的帧完全不动，重复运行是幂等的。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')
const mouth = '<path d="M46.5 68Q48.2 70 50 68Q51.8 70 53.5 68" fill="none" stroke="#32231E" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'

const targets = new Set(['neutral', 'curious', 'sleepy', 'shy', 'dragL', 'dragR'])
for (const n of ['blink1', 'blink2', 'blink3', 'blinkhalf', 'blinkclosed']) targets.add(n)
for (let i = 1; i <= 12; i++) targets.add(`idle${i}`)
for (const i of [1, 2, 3, 20, 21, 22]) targets.add(`long${i}`)
for (let i = 0; i < 4; i++) targets.add(`neutralwing${i}`)

let patched = 0
for (const name of [...targets].sort()) {
  const svgPath = join(dir, `companion-pig-${name}.svg`)
  const pngPath = join(dir, `companion-pig-${name}.png`)
  const svg = readFileSync(svgPath, 'utf8')
  if (svg.includes('M46.5 68Q48.2 70 50 68Q51.8 70 53.5 68')) continue
  const start = svg.indexOf('<g data-part="face">')
  if (start < 0) throw new Error(`no face group in ${svgPath}`)
  const close = svg.indexOf('</g>', start)
  if (close < 0) throw new Error(`no closing face group in ${svgPath}`)
  const out = svg.slice(0, close) + mouth + svg.slice(close)
  writeFileSync(svgPath, out)
  await sharp(Buffer.from(out), { density: 144 }).resize(256, 256).png().toFile(pngPath)
  patched++
}
console.log(`pig mouths patched: ${patched} frames`)

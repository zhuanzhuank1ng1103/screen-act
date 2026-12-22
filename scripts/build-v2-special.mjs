// V2（猫团 / 小幽灵 / 猪团）补齐 3 个特色表情：sleepy / curious / shy
// 保留 V2 固定的五基础 + 眨眼；只把新的 face 组替换进现有 neutral SVG。
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')

function withFace(shape, mood, face) {
  const p = join(dir, `companion-${shape}-neutral.svg`)
  const svg = readFileSync(p, 'utf8')
  const a = svg.indexOf('<g data-part="face">')
  const b = svg.indexOf('</g>', a)
  if (a < 0 || b < 0) throw new Error('no face group in ' + p)
  const out = svg.slice(0, a) + '<g data-part="face">' + face + '</g>' + svg.slice(b + 4)
  writeFileSync(join(dir, `companion-${shape}-${mood}.svg`), out)
  return sharp(Buffer.from(out), { density: 144 }).resize(256, 256).png().toFile(join(dir, `companion-${shape}-${mood}.png`))
}

function star4(x, y, s) {
  const k = s * 0.28
  return `<path d="M${x} ${y - s}L${x + k} ${y - k}L${x + s} ${y}L${x + k} ${y + k}L${x} ${y + s}L${x - k} ${y + k}L${x - s} ${y}L${x - k} ${y - k}Z" fill="#FFF7E5" opacity=".92"/>`
}

const catW = '<path d="M45 64Q47.5 67.5 50 64Q52.5 67.5 55 64" fill="none" stroke="#32231E" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>'
const catShyBlush = '<ellipse cx="27.6" cy="59.5" rx="4.2" ry="2.6" fill="#F4A5B6" opacity=".62"/><ellipse cx="72.4" cy="59.5" rx="4.2" ry="2.6" fill="#F4A5B6" opacity=".62"/>'
const catSleepy = `
  <path d="M33.2 52Q37 51 40.8 52Q40.3 58.2 37 58.2Q33.7 58.2 33.2 52Z" fill="url(#eye)"/>
  <path d="M59.2 52Q63 51 66.8 52Q66.3 58.2 63 58.2Q59.7 58.2 59.2 52Z" fill="url(#eye)"/>
  <circle cx="35.2" cy="55" r=".95" fill="#FFF7E5" opacity=".75"/><circle cx="61.2" cy="55" r=".95" fill="#FFF7E5" opacity=".75"/>
  <ellipse cx="50" cy="66.6" rx="2.2" ry="3" fill="#32231E"/>`
const catCurious = `
  <ellipse cx="37" cy="53" rx="4.4" ry="5.6" fill="url(#eye)"/><ellipse cx="63" cy="53" rx="4.4" ry="5.6" fill="url(#eye)"/>
  ${star4(35.8, 51.2, 2.1)}${star4(61.8, 51.2, 2.1)}
  <ellipse cx="50" cy="66.6" rx="2.2" ry="3" fill="#32231E"/>`
const catShy = `
  <path d="M33.4 48.6L40.6 53L33.4 57.4M66.6 48.6L59.4 53L66.6 57.4" fill="none" stroke="#32231E" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>
  ${catW}${catShyBlush}`
// 猫团 v9 重做后，8 表情 + 5 blink 由 build-cat-v9-assets.mjs 一起生成（新耳朵/鼻子/胡须/尾巴坐标）。
// 这里不再覆盖 cat 的三个特殊表情，否则旧坐标的 face 会拼到新身体上。

const ghostW = '<path d="M46 65Q48 68 50 65Q52 68 54 65" fill="none" stroke="#32231E" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>'
const ghostBlush = '<ellipse cx="26.8" cy="59.8" rx="4.2" ry="2.5" fill="#F4A5B6" opacity=".6"/><ellipse cx="73.2" cy="59.8" rx="4.2" ry="2.5" fill="#F4A5B6" opacity=".6"/>'
const ghostSleepy = `
  <path d="M32.7 50.3Q36 49.4 39.3 50.3Q39 54.6 36 54.6Q33 54.6 32.7 50.3Z" fill="#32231E"/>
  <path d="M60.7 50.3Q64 49.4 67.3 50.3Q67 54.6 64 54.6Q61 54.6 60.7 50.3Z" fill="#32231E"/>
  <circle cx="35" cy="52.6" r=".75" fill="#FFF7E5" opacity=".85"/><circle cx="63" cy="52.6" r=".75" fill="#FFF7E5" opacity=".85"/>
  <ellipse cx="50" cy="66.5" rx="2.1" ry="2.8" fill="#32231E"/>`
const ghostCurious = `
  <ellipse cx="36" cy="51" rx="3.7" ry="4.8" fill="#32231E"/><ellipse cx="64" cy="51" rx="3.7" ry="4.8" fill="#32231E"/>
  ${star4(35, 49.3, 1.8)}${star4(63, 49.3, 1.8)}
  <ellipse cx="50" cy="66.3" rx="2.1" ry="2.8" fill="#32231E"/>`
const ghostShy = `
  <path d="M32.2 47.1L39.6 51L32.2 54.9M67.8 47.1L60.4 51L67.8 54.9" fill="none" stroke="#32231E" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  ${ghostW}${ghostBlush}`
await withFace('ghost', 'sleepy', ghostSleepy)
await withFace('ghost', 'curious', ghostCurious)
await withFace('ghost', 'shy', ghostShy)

const pigBlush = '<ellipse cx="28.5" cy="56.5" rx="5" ry="3" fill="#F4A5B6" opacity=".32"/><ellipse cx="71.5" cy="56.5" rx="5" ry="3" fill="#F4A5B6" opacity=".32"/>'
const pigMouth = '<path d="M46.5 68Q48.2 70 50 68Q51.8 70 53.5 68" fill="none" stroke="#32231E" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
const pigSleepy = `
  <path d="M33.2 45.6Q37 44.8 40.8 45.6Q40.4 50.4 37 50.4Q33.6 50.4 33.2 45.6Z" fill="#32231E"/>
  <path d="M59.2 45.6Q63 44.8 66.8 45.6Q66.4 50.4 63 50.4Q59.6 50.4 59.2 45.6Z" fill="#32231E"/>
  <circle cx="35.6" cy="47.6" r=".65" fill="#FFF7E5" opacity=".85"/><circle cx="61.6" cy="47.6" r=".65" fill="#FFF7E5" opacity=".85"/>
  ${pigMouth}`
const pigCurious = `
  <circle cx="37" cy="46.5" r="3.7" fill="#32231E"/><circle cx="63" cy="46.5" r="3.7" fill="#32231E"/>
  ${star4(36, 44.8, 1.7)}${star4(62, 44.8, 1.7)}${pigMouth}`
const pigShy = `
  <path d="M32.7 43.3L40 46.5L32.7 49.7M67.3 43.3L60 46.5L67.3 49.7" fill="none" stroke="#32231E" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  ${pigMouth}${pigBlush}`
await withFace('pig', 'sleepy', pigSleepy)
await withFace('pig', 'curious', pigCurious)
await withFace('pig', 'shy', pigShy)
console.log('V2 special expressions: ghost + pig written (cat is built by build-cat-v9-assets.mjs)')

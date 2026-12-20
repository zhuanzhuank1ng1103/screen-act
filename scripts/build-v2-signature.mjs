// V2「奶白软团三只」补齐和 V3 同一套互动槽的招牌帧：
// - 待机招牌：猫团卷尾巴轻摆 / 小幽灵风里轻荡 / 猪团小翅膀轻扇
// - 长按招牌：猫团慢慢卷尾伸懒腰、小幽灵飘一小圈、猪团扑扇翅膀托起自己
// - 拖动惯性：dragR/dragL 用 curious 脸，软部位往运动反方向滞后
// 每只每类各 12 / 22 / 2 帧；SVG + 256px PNG 写入 lib/overlay/assets。
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const here = dirname(fileURLToPath(import.meta.url))
const dir = join(here, '..', 'lib', 'overlay', 'assets')
const cache = {}

function base(shape, mood) {
  const key = `${shape}|${mood}`
  if (!cache[key]) cache[key] = readFileSync(join(dir, `companion-${shape}-${mood}.svg`), 'utf8')
  return cache[key]
}

function setAnimTransform(svg, token, tf) {
  const re = new RegExp(`(<g\\b[^>]*\\bdata-anim="${token}"[^>]*?\\btransform=")[^"]*(")`)
  if (!re.test(svg)) throw new Error(`missing anim group ${token}`)
  return svg.replace(re, `$1${tf}$2`)
}

function wrapBody(svg) {
  if (svg.includes('data-anim="body"')) return svg
  const defsEnd = svg.indexOf('</defs>')
  const svgOpenEnd = svg.indexOf('>', svg.indexOf('<svg')) + 1
  let pos = defsEnd >= 0 ? defsEnd + '</defs>'.length : svgOpenEnd
  while (/\s/.test(svg[pos])) pos++
  if (!svg.startsWith('<g', pos)) throw new Error('root group not found')
  const end = svg.lastIndexOf('</svg>')
  if (end < 0) throw new Error('</svg> not found')
  return svg.slice(0, pos) + '<g data-anim="body" transform="translate(0 0)">' + svg.slice(pos, end) + '</g>' + svg.slice(end)
}

/* ---------- 猫团：把 v9 的卷尾巴两条路径单独包成 data-anim="tail" ---------- */
function catBase(mood) {
  let svg = base('cat', mood)
  if (!svg.includes('data-anim="tail"')) {
    const a = svg.indexOf('<path d="M77 79')
    const hi = svg.indexOf('<path d="M86 61', a)
    if (a < 0 || hi < 0) throw new Error('cat tail paths not found')
    const end = svg.indexOf('/>', hi) + 2
    svg = svg.slice(0, a) + '<g data-anim="tail" transform="translate(0 0)">' + svg.slice(a, end) + '</g>' + svg.slice(end)
  }
  return wrapBody(svg)
}

/* ---------- 小幽灵 ---------- */
function ghostBase(mood) {
  return wrapBody(base('ghost', mood))
}

/* ---------- 猪团：翅膀两侧各自包一层 data-anim，再给整组翅膀一个外层 data-anim="wings" ---------- */
function pigBase(mood) {
  let svg = base('pig', mood)
  if (!svg.includes('data-anim="wingL"')) {
    const leftOld = '<g data-part="wings"><g stroke="#6A5548"'
    const leftNew = '<g data-anim="wings" data-part="wings" transform="translate(0 0)"><g data-anim="wingL" transform="rotate(0 24 50)" stroke="#6A5548"'
    if (!svg.includes(leftOld)) throw new Error('pig wings block (left) not found')
    svg = svg.replace(leftOld, leftNew)
    const rightOld = '<g transform="translate(100 0) scale(-1 1)"><g stroke="#6A5548"'
    const rightNew = '<g transform="translate(100 0) scale(-1 1)"><g data-anim="wingR" transform="rotate(0 24 50)" stroke="#6A5548"'
    if (!svg.includes(rightOld)) throw new Error('pig wings block (right) not found')
    svg = svg.replace(rightOld, rightNew)
  }
  return wrapBody(svg)
}

async function emit(shape, name, svg) {
  writeFileSync(join(dir, `companion-${shape}-${name}.svg`), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, `companion-${shape}-${name}.png`))
}

/* ===================================================================== */
/* 待机招牌（12 帧）                                                      */
/* ===================================================================== */

// 猫团 · 卷卷尾轻轻摆一摆，小身子跟着微微晃
const CAT_IDLE_MS = [80, 90, 95, 100, 100, 95, 90, 90, 95, 100, 95, 90]
{
  const tail = [0, 4, 7, 8, 5, 0, -5, -8, -8, -5, -2, 0]
  const rot = [0, 0.3, 0.7, 1.0, 0.7, 0.2, -0.3, -0.8, -1.0, -0.6, -0.2, 0]
  for (let i = 0; i < 12; i++) {
    let svg = catBase('neutral')
    svg = setAnimTransform(svg, 'body', `rotate(${rot[i]} 50 88)`)
    svg = setAnimTransform(svg, 'tail', `rotate(${tail[i]} 79 79)`)
    await emit('cat', `idle${i + 1}`, svg)
  }
}

// 小幽灵 · 像风里轻轻荡一下（绕底部慢慢摆）
const GHOST_IDLE_MS = [95, 100, 105, 105, 100, 95, 95, 95, 100, 100, 100, 95]
{
  const rot = [0, -1.4, -2.8, -3.6, -2.8, -1.2, 0.6, 2.2, 3.4, 3.6, 2.4, 0]
  const dy = [0, -0.3, -0.6, -0.7, -0.5, -0.2, 0, 0.2, 0.3, 0.3, 0.2, 0]
  for (let i = 0; i < 12; i++) {
    let svg = ghostBase('neutral')
    svg = setAnimTransform(svg, 'body', `translate(0 ${dy[i]}) rotate(${rot[i]} 50 86)`)
    await emit('ghost', `idle${i + 1}`, svg)
  }
}

// 猪团 · 小翅膀轻轻扇一扇，身子跟着轻点一下
const PIG_IDLE_MS = [90, 95, 100, 100, 95, 90, 90, 90, 95, 95, 95, 90]
{
  const w = [0, -8, -14, -12, -4, 6, 12, 10, 2, -5, -3, 0]
  const dy = [0, 0.15, 0.35, 0.5, 0.4, 0.15, -0.1, -0.2, -0.1, 0.1, 0.1, 0]
  for (let i = 0; i < 12; i++) {
    let svg = pigBase('neutral')
    svg = setAnimTransform(svg, 'body', `translate(0 ${dy[i]})`)
    svg = setAnimTransform(svg, 'wingL', `rotate(${w[i]} 24 50)`)
    svg = setAnimTransform(svg, 'wingR', `rotate(${w[i]} 24 50)`)
    await emit('pig', `idle${i + 1}`, svg)
  }
}

/* ===================================================================== */
/* 长按招牌（22 帧 ×100ms）                                               */
/* ===================================================================== */

// 猫团 · 卷尾巴慢慢抬起来扫个大弧，伸个懒腰后困困地眯眼
{
  const face = ['neutral', 'neutral', 'neutral', ...Array(12).fill('happy'), ...Array(5).fill('sleepy'), 'neutral', 'neutral']
  const tail = [0, -3, -8, -14, -20, -24, -24, -17, -7, 0, 5, 8, 8, 5, 0, -4, -8, -11, -14, -9, -4, 0]
  const scale = [1, 1.01, 1.02, 1.03, 1.04, 1.045, 1.04, 1.03, 1.02, 1.01, 1, 1, 1, 1.005, 1.01, 1.015, 1.02, 1.02, 1.015, 1.01, 1.005, 1]
  const rot = [0, -0.5, -1, -1.4, -1.2, -0.6, 0, 0.6, 1.2, 1.4, 1, 0.2, -0.5, -1, -0.6, 0, 0.5, 1, 1.2, 0.8, 0.3, 0]
  for (let i = 0; i < 22; i++) {
    let svg = catBase(face[i])
    svg = setAnimTransform(svg, 'body', `rotate(${rot[i]} 50 88)`)
    svg = setAnimTransform(svg, 'tail', `translate(79 79) rotate(${tail[i]}) scale(${scale[i]}) translate(-79 -79)`)
    await emit('cat', `long${i + 1}`, svg)
  }
}

// 小幽灵 · 往左飘起来 → 横着荡到右边 → 慢慢落回来，最后感激地闭眼
{
  const F = [
    ['neutral', 0, 0, 0], ['neutral', -0.2, -0.3, -1], ['neutral', -0.6, -0.8, -2.5],
    ['curious', -1.1, -1.4, -4], ['curious', -1.6, -1.9, -5.2], ['curious', -2.0, -2.4, -6],
    ['curious', -2.3, -2.8, -6.2], ['happy', -2.3, -3.0, -5.5], ['happy', -1.7, -3.1, -4],
    ['happy', -0.6, -3.2, -1.8], ['happy', 0.6, -3.2, 0.6], ['happy', 1.6, -3.1, 2.8],
    ['happy', 2.3, -2.9, 4.5], ['happy', 2.6, -2.6, 5.4], ['happy', 2.5, -2.2, 5.2],
    ['happy', 2.0, -1.8, 4], ['grateful', 1.3, -1.3, 2.4], ['grateful', 0.5, -0.9, 1],
    ['grateful', -0.1, -0.5, -0.4], ['neutral', -0.5, -0.2, -1], ['neutral', -0.3, -0.1, -0.6], ['neutral', 0, 0, 0],
  ]
  for (let i = 0; i < 22; i++) {
    const [face, x, y, r] = F[i]
    let svg = ghostBase(face)
    svg = setAnimTransform(svg, 'body', `translate(${x} ${y}) rotate(${r} 50 86)`)
    await emit('ghost', `long${i + 1}`, svg)
  }
}

// 猪团 · 鼓起勇气扑扇小翅膀，把自己托起来一点点，再稳稳落地
{
  const face = ['neutral', 'neutral', 'neutral', ...Array(16).fill('happy'), 'neutral', 'neutral', 'neutral']
  const w = [0, -7, -14, -12, -4, 4, 9, 10, 6, 0, -8, -13, -9, 0, 8, 10, 5, -3, -10, -6, 0, 0]
  const dy = [0, -0.15, -0.3, -0.5, -0.8, -1.2, -1.6, -2.0, -2.4, -2.7, -2.9, -3.0, -2.9, -2.6, -2.2, -1.8, -1.3, -0.9, -0.5, -0.2, 0.1, 0]
  for (let i = 0; i < 22; i++) {
    let svg = pigBase(face[i])
    svg = setAnimTransform(svg, 'body', `translate(0 ${dy[i]})`)
    svg = setAnimTransform(svg, 'wingL', `rotate(${w[i]} 24 50)`)
    svg = setAnimTransform(svg, 'wingR', `rotate(${w[i]} 24 50)`)
    await emit('pig', `long${i + 1}`, svg)
  }
}

/* ===================================================================== */
/* 拖动方向帧（curious 脸；软部位向运动反方向滞后）                          */
/* ===================================================================== */
for (const D of ['R', 'L']) {
  const lag = D === 'R' ? -1 : 1

  // 猫团：卷尾巴滞后，身子轻微跟着倾
  {
    let svg = catBase('curious')
    svg = setAnimTransform(svg, 'body', `rotate(${lag * 1.0} 50 88)`)
    svg = setAnimTransform(svg, 'tail', `translate(${(lag * 0.9).toFixed(2)} 0.8) rotate(${lag * 5} 79 79)`)
    await emit('cat', `drag${D}`, svg)
  }

  // 小幽灵：软软的身子整体往反方向落后
  {
    let svg = ghostBase('curious')
    svg = setAnimTransform(svg, 'body', `translate(${(lag * 2.6).toFixed(2)} 1.0) rotate(${lag * 4.5} 50 86)`)
    await emit('ghost', `drag${D}`, svg)
  }

  // 猪团：三层小翅膀滞后，身体微微前倾
  {
    let svg = pigBase('curious')
    svg = setAnimTransform(svg, 'body', `translate(${(lag * 1.2).toFixed(2)} 0.8) rotate(${lag * 1.8} 50 60)`)
    svg = setAnimTransform(svg, 'wings', `translate(${(lag * 2.6).toFixed(2)} 1.3) rotate(${lag * 4} 50 52)`)
    await emit('pig', `drag${D}`, svg)
  }
}

writeFileSync(join(here, 'v2-idle-durations.json'),
  JSON.stringify({ cat: CAT_IDLE_MS, ghost: GHOST_IDLE_MS, pig: PIG_IDLE_MS }, null, 2))
console.log('V2 signature frames:', {
  cat: { idle: 12, long: 22, drag: 2, idleTotal: CAT_IDLE_MS.reduce((a, b) => a + b, 0) },
  ghost: { idle: 12, long: 22, drag: 2, idleTotal: GHOST_IDLE_MS.reduce((a, b) => a + b, 0) },
  pig: { idle: 12, long: 22, drag: 2, idleTotal: PIG_IDLE_MS.reduce((a, b) => a + b, 0) },
})

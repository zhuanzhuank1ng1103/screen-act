// V3 待机招牌动作的专用帧（随机 8–14s 偶尔来一次）
// 小羊团：奶油卷 duang（压一下 → 过冲 → 余震）
// 仓鼠团：腮帮一鼓一鼓
// 小树懒：抱抱收紧 + 慢眨眼
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')

function setAnimTransform(svg, token, tf) {
  const re = new RegExp(`(<g data-anim="${token}" transform=")[^"]*(">)`)
  if (!re.test(svg)) throw new Error('missing anim group ' + token)
  return svg.replace(re, `$1${tf}$2`)
}

async function emit(shape, i, svg) {
  const name = `companion-${shape}-idle${i}`
  writeFileSync(join(dir, name + '.svg'), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, name + '.png'))
  console.log(name)
}

// 小羊团 · 奶油卷 duang（3 个动作帧；前后静止由 overlay 的 null 覆盖自动接回）
{
  const base = readFileSync(join(dir, 'companion-sheep-neutral.svg'), 'utf8')
  const steps = [
    { rot: -1.2, sx: 1.05, sy: 0.91, horn: -3.5 },
    { rot: 1.1, sx: 0.96, sy: 1.055, horn: 3.2 },
    { rot: -0.5, sx: 1.018, sy: 0.986, horn: -1.2 },
  ]
  for (let i = 0; i < steps.length; i++) {
    const { rot, sx, sy, horn } = steps[i]
    let svg = setAnimTransform(base, 'swirl', `translate(50 35) rotate(${rot}) scale(${sx} ${sy}) translate(-50 -35)`)
    svg = setAnimTransform(svg, 'horns', `translate(50 35) rotate(${horn}) translate(-50 -35)`)
    await emit('sheep', i + 1, svg)
  }
}

// 仓鼠团 · 腮帮：鼓起 → 最大 → 保持 → 放气（第 5 帧落定=回待机）
{
  const base = readFileSync(join(dir, 'companion-hamster-neutral.svg'), 'utf8')
  const sc = [1.08, 1.17, 1.17, 1.05]
  for (let i = 0; i < sc.length; i++) {
    let svg = setAnimTransform(base, 'cheek-left', `translate(20.5 68) scale(${sc[i]}) translate(-20.5 -68)`)
    svg = setAnimTransform(svg, 'cheek-right', `translate(79.5 68) scale(${sc[i]}) translate(-79.5 -68)`)
    await emit('hamster', i + 1, svg)
  }
}

// 小树懒 · 半闭眼 → 抱紧（闭眼）→ 半闭眼
{
  const half = readFileSync(join(dir, 'companion-sloth-blinkhalf.svg'), 'utf8')
  const closed = readFileSync(join(dir, 'companion-sloth-blinkclosed.svg'), 'utf8')
  const steps = [
    { svg: half, arms: 0.992 },
    { svg: closed, arms: 0.955 },
    { svg: half, arms: 0.992 },
  ]
  for (let i = 0; i < steps.length; i++) {
    const svg = setAnimTransform(steps[i].svg, 'arms', `translate(50 68) scale(${steps[i].arms}) translate(-50 -68)`)
    await emit('sloth', i + 1, svg)
  }
}

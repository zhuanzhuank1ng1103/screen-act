// V3 长按特动的「专用帧」：在已有 SVGs 上只改 data-anim 分组
// - 小羊团：奶油卷转一圈（swirl 绕 (50,35) 转 30→360°）
// - 仓鼠团：腮帮鼓满再噗地放气（cheek scale）
// - 小树懒：一个更大的抱抱（arms scale）
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')
const log = []

function setAnimTransform(svg, token, tf) {
  const re = new RegExp(`(<g data-anim="${token}" transform=")[^"]*(">)`)
  if (!re.test(svg)) throw new Error('missing anim group ' + token)
  return svg.replace(re, `$1${tf}$2`)
}

async function emit(shape, index, svg) {
  const name = `companion-${shape}-long${index}`
  writeFileSync(join(dir, name + '.svg'), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, name + '.png'))
  log.push(name)
}

// sheep: 7 frames — 风车/奶油卷转一圈
{
  const base = readFileSync(join(dir, 'companion-sheep-happy.svg'), 'utf8')
  const angles = [30, 95, 160, 225, 290, 340, 360]
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i]
    let svg = setAnimTransform(base, 'swirl', `translate(50 35) rotate(${a}) scale(1 1) translate(-50 -35)`)
    // 小卷角轻微反向颤一下（不是必须）
    svg = setAnimTransform(svg, 'horns', `translate(50 35) rotate(${(-a * 0.045).toFixed(2)}) translate(-50 -35)`)
    await emit('sheep', i + 1, svg)
  }
}

// hamster: 6 frames — 鼓得慢慢更大，再噗地放掉
{
  const base = readFileSync(join(dir, 'companion-hamster-happy.svg'), 'utf8')
  const scales = [1.09, 1.17, 1.25, 1.25, 1.05, 1.0]
  for (let i = 0; i < scales.length; i++) {
    const s = scales[i]
    let svg = setAnimTransform(base, 'cheek-left', `translate(20.5 68) scale(${s}) translate(-20.5 -68)`)
    svg = setAnimTransform(svg, 'cheek-right', `translate(79.5 68) scale(${s}) translate(-79.5 -68)`)
    await emit('hamster', i + 1, svg)
  }
}

// sloth: 6 frames — 抱得更紧、慢慢晃一下
{
  const base = readFileSync(join(dir, 'companion-sloth-happy.svg'), 'utf8')
  const scales = [1.06, 1.11, 1.15, 1.15, 1.10, 1.03]
  for (let i = 0; i < scales.length; i++) {
    const s = scales[i]
    let svg = setAnimTransform(base, 'arms', `translate(50 68) scale(${s}) translate(-50 -68)`)
    await emit('sloth', i + 1, svg)
  }
}

console.log('long-press frames:', log.length)

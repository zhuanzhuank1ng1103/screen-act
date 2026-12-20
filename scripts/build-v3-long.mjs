// V3 长按特动 · 「困困毛绒」主题版
// 小羊团：奶油卷像发条一样慢慢转一圈，然后眯眼打个盹（22 帧 ×100ms）
// 仓鼠团：把困意慢慢藏进腮帮，鼓满、停一下，再慢慢呼出来（22 帧 ×100ms）
// 小树懒：抱抱慢慢收紧、眼皮慢慢合上、再松回来（22 帧 ×100ms）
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
  const name = `companion-${shape}-long${i + 1}`
  writeFileSync(join(dir, name + '.svg'), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, name + '.png'))
}

const cache = {}
function base(shape, face) {
  const key = `${shape}|${face}`
  if (!cache[key]) cache[key] = readFileSync(join(dir, `companion-${shape}-${face}.svg`), 'utf8')
  return cache[key]
}

// ---- 小羊团 · 奶油卷慢慢转一圈，再困困地眯眼 ----
{
  const frames = [
    ['neutral', -10, 2.5], ['neutral', -2, 1.5], ['happy', 30, -2], ['happy', 75, -4],
    ['happy', 125, -5], ['happy', 175, -4], ['happy', 225, -2], ['happy', 275, 0],
    ['happy', 320, 2.5], ['happy', 350, 4], ['happy', 370, 2.5], ['happy', 365, 0.5],
    ['happy', 356, -1.5], ['happy', 360, 0], ['happy', 360, 0], ['happy', 360, 0],
    ['sleepy', 360, 0], ['sleepy', 360, 0], ['sleepy', 360, 0], ['sleepy', 360, 0], ['sleepy', 360, 0],
    ['neutral', 360, 0],
  ]
  for (let i = 0; i < frames.length; i++) {
    const [face, rot, horn] = frames[i]
    let svg = setAnimTransform(base('sheep', face), 'swirl', `translate(50 35) rotate(${rot}) scale(1 1) translate(-50 -35)`)
    svg = setAnimTransform(svg, 'horns', `translate(50 35) rotate(${horn}) translate(-50 -35)`)
    await emit('sheep', i, svg)
  }
}

// ---- 仓鼠团 · 把困意慢慢藏进腮帮，再慢慢呼出来 ----
{
  const frames = [
    ['neutral', 1], ['neutral', 1.015], ['neutral', 1.035], ['grateful', 1.06], ['grateful', 1.09],
    ['grateful', 1.12], ['happy', 1.145], ['happy', 1.165], ['happy', 1.18], ['happy', 1.19],
    ['happy', 1.195], ['happy', 1.195], ['happy', 1.19], ['happy', 1.175], ['happy', 1.15],
    ['happy', 1.12], ['sleepy', 1.09], ['sleepy', 1.06], ['sleepy', 1.04], ['sleepy', 1.025],
    ['neutral', 1.012], ['neutral', 1.004],
  ]
  for (let i = 0; i < frames.length; i++) {
    const [face, c] = frames[i]
    let svg = setAnimTransform(base('hamster', face), 'cheek-left', `translate(20.5 68) scale(${c}) translate(-20.5 -68)`)
    svg = setAnimTransform(svg, 'cheek-right', `translate(79.5 68) scale(${c}) translate(-79.5 -68)`)
    await emit('hamster', i, svg)
  }
}

// ---- 小树懒 · 抱抱慢慢收紧、眼皮慢慢闭上、再松回来 ----
{
  const frames = [
    ['neutral', 1], ['blinkhalf', 0.996], ['blinkhalf', 0.99], ['blinkhalf', 0.983],
    ['blinkhalf', 0.975], ['blinkclosed', 0.966], ['blinkclosed', 0.957], ['blinkclosed', 0.95],
    ['blinkclosed', 0.945], ['blinkclosed', 0.942], ['blinkclosed', 0.942], ['blinkclosed', 0.945],
    ['blinkclosed', 0.95], ['blinkclosed', 0.957], ['blinkhalf', 0.966], ['blinkhalf', 0.976],
    ['blinkhalf', 0.987], ['blinkhalf', 0.994], ['sleepy', 0.997], ['sleepy', 0.999],
    ['neutral', 1], ['neutral', 1],
  ]
  for (let i = 0; i < frames.length; i++) {
    const [face, a] = frames[i]
    const svg = setAnimTransform(base('sloth', face), 'arms', `translate(50 68) scale(${a}) translate(-50 -68)`)
    await emit('sloth', i, svg)
  }
}

console.log('long frames: 22 each (100ms/frame), total 2200ms')

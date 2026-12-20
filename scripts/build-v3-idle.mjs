// V3 待机招牌动作 · 轻柔慢版（空闲 8–14s 随机一次）
// 小羊团「奶油卷轻 duang」12 帧 ~1.15s；仓鼠团「腮帮慢慢鼓」15 帧 ~1.65s；
// 小树懒「抱抱慢眨眼」15 帧 ~1.71s。多帧小步进，避免原来 3–4 帧的突兀。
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
}

// 小羊团 · 奶油卷轻 duang：每一帧都往轻柔的阻尼弹簧走
const SHEEP_IDLE = [
  { ms: 80, sx: 1.012, sy: 0.975, rot: -0.25, horn: -0.6 },
  { ms: 100, sx: 1.035, sy: 0.945, rot: -0.55, horn: -1.6 },
  { ms: 110, sx: 1.012, sy: 1.025, rot: 0.25, horn: 0.8 },
  { ms: 110, sx: 0.982, sy: 1.042, rot: 0.6, horn: 1.6 },
  { ms: 105, sx: 0.989, sy: 1.018, rot: 0.35, horn: 0.9 },
  { ms: 100, sx: 0.998, sy: 0.988, rot: -0.15, horn: -0.5 },
  { ms: 95, sx: 1.004, sy: 0.986, rot: -0.25, horn: -0.7 },
  { ms: 95, sx: 1.004, sy: 1.008, rot: 0.1, horn: 0.3 },
  { ms: 90, sx: 1.001, sy: 1.01, rot: 0.1, horn: 0.25 },
  { ms: 90, sx: 0.999, sy: 0.994, rot: -0.05, horn: -0.15 },
  { ms: 90, sx: 1.001, sy: 1.003, rot: 0.02, horn: 0.05 },
  { ms: 90, sx: 1, sy: 1, rot: 0, horn: 0 },
]
{
  const base = readFileSync(join(dir, 'companion-sheep-neutral.svg'), 'utf8')
  for (let i = 0; i < SHEEP_IDLE.length; i++) {
    const s = SHEEP_IDLE[i]
    let svg = setAnimTransform(base, 'swirl', `translate(50 35) rotate(${s.rot}) scale(${s.sx} ${s.sy}) translate(-50 -35)`)
    svg = setAnimTransform(svg, 'horns', `translate(50 35) rotate(${s.horn}) translate(-50 -35)`)
    await emit('sheep', i + 1, svg)
  }
}

// 仓鼠团 · 腮帮慢慢鼓起来，再慢慢放掉
const HAMSTER_IDLE = [
  { ms: 110, cheek: 1.012 }, { ms: 110, cheek: 1.03 }, { ms: 115, cheek: 1.052 },
  { ms: 115, cheek: 1.075 }, { ms: 110, cheek: 1.095 }, { ms: 110, cheek: 1.11 },
  { ms: 110, cheek: 1.12 }, { ms: 110, cheek: 1.125 }, { ms: 110, cheek: 1.12 },
  { ms: 110, cheek: 1.105 }, { ms: 110, cheek: 1.085 }, { ms: 110, cheek: 1.06 },
  { ms: 110, cheek: 1.035 }, { ms: 105, cheek: 1.015 }, { ms: 100, cheek: 1 },
]
{
  const base = readFileSync(join(dir, 'companion-hamster-neutral.svg'), 'utf8')
  for (let i = 0; i < HAMSTER_IDLE.length; i++) {
    const c = HAMSTER_IDLE[i].cheek
    let svg = setAnimTransform(base, 'cheek-left', `translate(20.5 68) scale(${c}) translate(-20.5 -68)`)
    svg = setAnimTransform(svg, 'cheek-right', `translate(79.5 68) scale(${c}) translate(-79.5 -68)`)
    await emit('hamster', i + 1, svg)
  }
}

// 小树懒 · 慢慢闭眼，手臂慢慢抱紧，再慢慢放开
const SLOTH_IDLE = [
  { ms: 110, mood: 'blinkhalf', arms: 0.997 }, { ms: 110, mood: 'blinkhalf', arms: 0.994 },
  { ms: 110, mood: 'blinkhalf', arms: 0.988 }, { ms: 110, mood: 'blinkhalf', arms: 0.98 },
  { ms: 120, mood: 'blinkclosed', arms: 0.973 }, { ms: 120, mood: 'blinkclosed', arms: 0.965 },
  { ms: 120, mood: 'blinkclosed', arms: 0.958 }, { ms: 120, mood: 'blinkclosed', arms: 0.955 },
  { ms: 120, mood: 'blinkclosed', arms: 0.958 }, { ms: 120, mood: 'blinkhalf', arms: 0.965 },
  { ms: 120, mood: 'blinkhalf', arms: 0.973 }, { ms: 120, mood: 'blinkhalf', arms: 0.984 },
  { ms: 110, mood: 'blinkhalf', arms: 0.993 }, { ms: 100, mood: 'neutral', arms: 0.998 },
  { ms: 100, mood: 'neutral', arms: 1 },
]
{
  const cache = {}
  for (let i = 0; i < SLOTH_IDLE.length; i++) {
    const s = SLOTH_IDLE[i]
    if (!cache[s.mood]) cache[s.mood] = readFileSync(join(dir, `companion-sloth-${s.mood}.svg`), 'utf8')
    const svg = setAnimTransform(cache[s.mood], 'arms', `translate(50 68) scale(${s.arms}) translate(-50 -68)`)
    await emit('sloth', i + 1, svg)
  }
}

writeFileSync(join(dir, '..', '..', '..', 'scripts', 'v3-idle-durations.json'),
  JSON.stringify({ sheep: SHEEP_IDLE.map((x) => x.ms), hamster: HAMSTER_IDLE.map((x) => x.ms), sloth: SLOTH_IDLE.map((x) => x.ms) }, null, 2))
console.log('idle frames:', { sheep: SHEEP_IDLE.length, hamster: HAMSTER_IDLE.length, sloth: SLOTH_IDLE.length })

// V3 拖动「被拎起来」的软部位惯性帧：按横向速度方向，软部件往运动反方向滞后。
// 基础表情用 curious；外壳的拉伸/倾斜/下垂仍由 Overlay 实时算。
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

async function emit(shape, dirName, svg) {
  const name = `companion-${shape}-drag${dirName}`
  writeFileSync(join(dir, name + '.svg'), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, name + '.png'))
  console.log(name)
}

for (const dirName of ['R', 'L']) {
  // dirName = 运动方向；软部位滞后方向相反
  const lag = dirName === 'R' ? -1 : 1

  const sheep = readFileSync(join(dir, 'companion-sheep-curious.svg'), 'utf8')
  let ss = setAnimTransform(sheep, 'swirl', `translate(${(lag * 2.6).toFixed(2)} 1.5) translate(50 35) rotate(${lag * 2}) scale(1 1) translate(-50 -35)`)
  ss = setAnimTransform(ss, 'horns', `translate(${(lag * 2.2).toFixed(2)} 1.2) translate(50 35) rotate(${lag * 4}) translate(-50 -35)`)
  await emit('sheep', dirName, ss)

  const hamster = readFileSync(join(dir, 'companion-hamster-curious.svg'), 'utf8')
  let hs = setAnimTransform(hamster, 'cheek-left', `translate(${(lag * 2).toFixed(2)} 1.4) translate(20.5 68) scale(1.02) translate(-20.5 -68)`)
  hs = setAnimTransform(hs, 'cheek-right', `translate(${(lag * 2).toFixed(2)} 1.4) translate(79.5 68) scale(1.02) translate(-79.5 -68)`)
  await emit('hamster', dirName, hs)

  const sloth = readFileSync(join(dir, 'companion-sloth-curious.svg'), 'utf8')
  const yl = setAnimTransform(sloth, 'arms', `translate(${(lag * 2.5).toFixed(2)} 1.6) translate(50 68) rotate(${lag * 4}) translate(-50 -68)`)
  await emit('sloth', dirName, yl)
}

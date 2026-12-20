// V4「玩偶系列 · 垂耳兔」三只：把 doll系列 交图（A 到 F）的 81 张 PNG 做成可用的 256px 素材。
// 每只 27 帧：8 表情 + 5 眨眼 + 6 待机 + 6 长按 + dragL / dragR。
// 同时生成 6 枚共用情绪符号（emotion-v4-*.png）和三只的「原色」设置页预览。
// V4 不参与调色：只保留 original 预览，不改动原画配色。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const assets = join(root, 'lib', 'overlay', 'assets')
const source = join(root, '..', '..', 'two-形象设计', 'doll系列', '交图-20261220-A到F', '交图区')
const clientSrc = join(root, 'client.src')

const shapes = [
  { id: 'doll_red', dir: '01-兔耳红毛衣' },
  { id: 'doll_gray', dir: '02-兔耳金发灰黑毛衣' },
  { id: 'doll_plum', dir: '03-兔耳芋泥紫发白毛衣暗红丝' },
]
const moods = {
  待机: 'neutral', 开心: 'happy', 思考: 'thinking', 惊讶: 'surprised',
  感激: 'grateful', 困倦: 'sleepy', 好奇: 'curious', 害羞: 'shy',
}
const subdirs = { 眨眼: '', 待机招牌: 'idle', 长按招牌: 'long', 拖动: '' }

if (!existsSync(source)) throw new Error(`V4 交图目录不存在：${source}`)

let made = 0
for (const shape of shapes) {
  const dir = join(source, shape.dir)
  for (const [cn, en] of Object.entries(moods)) {
    const from = join(dir, `0${Object.keys(moods).indexOf(cn) + 1}-${cn}.png`)
    if (!existsSync(from)) throw new Error(`missing ${from}`)
    await sharp(from).resize(256, 256, { fit: 'fill', kernel: 'lanczos3' }).png().toFile(join(assets, `companion-${shape.id}-${en}.png`))
    made++
  }
  for (const [sub, prefix] of Object.entries(subdirs)) {
    const files = sub === '待机招牌' || sub === '长按招牌'
      ? Array.from({ length: 6 }, (_, i) => `${prefix}${i + 1}.png`)
      : sub === '眨眼'
        ? ['blink1.png', 'blink2.png', 'blink3.png', 'blinkclosed.png', 'blinkhalf.png']
        : ['dragL.png', 'dragR.png']
    for (const file of files) {
      const from = join(dir, sub, file)
      if (!existsSync(from)) throw new Error(`missing ${from}`)
      await sharp(from).resize(256, 256, { fit: 'fill', kernel: 'lanczos3' }).png()
        .toFile(join(assets, `companion-${shape.id}-${file.replace(/\.png$/, '')}.png`))
      made++
    }
  }
  console.log(shape.id, 'done')
}

// 三只共用的 V4 情绪符号：交图是 256px，直接收；用 emotion-v4-* 避免覆盖 V2 的 emotion-*。
for (const key of ['thinking', 'happy', 'surprised', 'grateful', 'sleepy', 'curious']) {
  const from = join(source, '系列共用-情绪符号', `emotion-${key}.png`)
  if (!existsSync(from)) throw new Error(`missing ${from}`)
  await sharp(from).resize(256, 256, { fit: 'fill', kernel: 'lanczos3' }).png().toFile(join(assets, `emotion-v4-${key}.png`))
  made++
}

// 设置页预览：V4 不做调色，只存 original 预览。
const previews = {}
for (const shape of shapes) {
  const buf = await sharp(join(assets, `companion-${shape.id}-neutral.png`)).resize(128, 128, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer()
  previews[shape.id] = { original: 'data:image/png;base64,' + buf.toString('base64') }
}
const previewFile = join(clientSrc, '11-v4-previews.js')
writeFileSync(previewFile,
  '// V4「玩偶系列 · 垂耳兔」设置页预览（只保留原色，V4 不支持调色）\n' +
  'const COMPANION_PREVIEWS_V4 = ' + JSON.stringify(previews) + '\n' +
  'Object.assign(COMPANION_PREVIEWS, COMPANION_PREVIEWS_V4)\n')
console.log('V4 assets written:', made, 'files; previews in', previewFile)

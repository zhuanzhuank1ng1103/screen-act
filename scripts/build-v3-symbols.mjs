// V3「困困毛绒三只」专属情绪符号（256px 透明 PNG）
// 与 V2 的 3D emoji 不同：奶油暖色 + 圆乎乎描边的毛绒小物。
// thinking=毛线团 / happy=软星星 / surprised=感叹号 / grateful=毛绒心 / sleepy=Zzz / curious=问号
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')

const head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">'
const tail = '</svg>'

const icons = {
  'thinking': `${head}
    <g stroke-linecap="round" stroke-linejoin="round">
      <circle cx="122" cy="122" r="76" fill="#FFF3D9" stroke="#6A5548" stroke-width="16"/>
      <path d="M122 114C122 88 150 80 164 98C180 118 168 152 138 160C104 170 70 144 72 112C74 80 100 60 134 62C168 64 196 92 194 126C192 162 166 186 132 188" fill="none" stroke="#D5A066" stroke-width="15"/>
      <path d="M128 44C122 26 146 18 156 30C166 42 151 52 138 48" fill="#FFF3D9" stroke="#6A5548" stroke-width="15"/>
      <path d="M174 184C192 196 202 214 200 234" fill="none" stroke="#6A5548" stroke-width="15"/>
    </g>${tail}`,
  'happy': `${head}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M128 28L148 94L216 116L148 138L128 206L108 138L40 116L108 94Z" fill="#F9E3A6" stroke="#6A5548" stroke-width="16"/>
      <path d="M196 30L200 42L212 46L200 50L196 62L192 50L180 46L192 42Z" fill="#FFF7E5" stroke="#D5A066" stroke-width="6"/>
      <circle cx="40" cy="202" r="8" fill="#F4A5B6"/>
    </g>${tail}`,
  'surprised': `${head}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M128 40C98 40 92 68 102 102L118 152C122 164 134 164 138 152L154 102C164 68 158 40 128 40Z" fill="#F1D2A4" stroke="#6A5548" stroke-width="15"/>
      <circle cx="128" cy="198" r="20" fill="#F1D2A4" stroke="#6A5548" stroke-width="15"/>
    </g>${tail}`,
  'grateful': `${head}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M128 208C92 184 46 150 46 108C46 68 102 56 128 88C154 56 210 68 210 108C210 150 164 184 128 208Z" fill="#FFD4D6" stroke="#6A5548" stroke-width="16"/>
      <path d="M88 102C92 88 106 84 118 88" fill="none" stroke="#FFF7E5" stroke-width="12"/>
    </g>${tail}`,
  'sleepy': `${head}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="M108 40H180L110 120H184" stroke="#6A5548" stroke-width="18"/>
      <path d="M56 132H100L58 182H104" stroke="#D5A066" stroke-width="14"/>
      <path d="M184 148H222L184 190H224" stroke="#6A5548" stroke-width="12"/>
    </g>${tail}`,
  'curious': `${head}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M84 96C84 44 176 38 176 96C176 128 132 134 128 168" fill="none" stroke="#6A5548" stroke-width="20"/>
      <circle cx="128" cy="206" r="17" fill="#6A5548"/>
    </g>${tail}`,
}

for (const [k, svg] of Object.entries(icons)) {
  writeFileSync(join(dir, `emotion-v3-${k}.svg`), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, `emotion-v3-${k}.png`))
  console.log('emotion-v3-' + k)
}

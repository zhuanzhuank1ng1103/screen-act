// V2「奶白软团三只」情绪符号 · 手绘贴纸版（重做旧 3D emoji）
// 与 V3 的暖棕奶油毛绒风区分：V2 用冷一点点的雾紫 / 奶粉色 + 圆润棕描边。
// thinking=思考泡泡 / happy=小音符 / surprised=带闪光线的感叹号 / grateful=桃心
// sleepy=月牙 / curious=问号泡 / shy=腮红斜线
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'overlay', 'assets')
const H = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">'
const T = '</svg>'
const LINE = '#6A5548'

const icons = {
  thinking: `${H}
    <g stroke="${LINE}" stroke-width="15" stroke-linejoin="round" stroke-linecap="round">
      <circle cx="110" cy="106" r="74" fill="#E7DEFF"/>
      <circle cx="191" cy="192" r="24" fill="#E7DEFF"/>
      <circle cx="226" cy="218" r="12" fill="#E7DEFF" stroke-width="10"/>
    </g>
    <g fill="${LINE}"><circle cx="82" cy="106" r="8"/><circle cx="110" cy="106" r="8"/><circle cx="138" cy="106" r="8"/></g>${T}`,
  happy: `${H}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M100 186V66M100 66L190 48V160" fill="none" stroke="${LINE}" stroke-width="18"/>
      <ellipse cx="67" cy="185" rx="34" ry="26" transform="rotate(-18 67 185)" fill="#FFC5D9" stroke="${LINE}" stroke-width="15"/>
      <ellipse cx="157" cy="158" rx="34" ry="26" transform="rotate(-18 157 158)" fill="#FFC5D9" stroke="${LINE}" stroke-width="15"/>
      <path d="M52 52l2 12 12 2-12 2-2 12-2-12-12-2 12-2z" fill="#FFF7E5" stroke="#D5A066" stroke-width="5"/>
    </g>${T}`,
  surprised: `${H}
    <g fill="none" stroke="${LINE}" stroke-width="13" stroke-linecap="round">
      <path d="M52 65L34 45M204 65L222 45M35 132L16 136M221 132L240 136M44 188L30 207M212 188L226 207"/>
    </g>
    <g stroke="${LINE}" stroke-width="15" stroke-linejoin="round">
      <path d="M128 46C102 46 97 70 105 100L121 149C125 161 137 161 141 149L157 100C165 70 154 46 128 46Z" fill="#FFB7CC"/>
      <circle cx="131" cy="196" r="20" fill="#FFB7CC"/>
    </g>${T}`,
  grateful: `${H}
    <g stroke="${LINE}" stroke-width="15" stroke-linejoin="round" stroke-linecap="round">
      <path d="M128 207C94 185 46 151 46 109C46 67 103 56 128 89C153 56 210 67 210 109C210 151 162 185 128 207Z" fill="#FFC1D8"/>
      <path d="M86 103C91 88 106 84 118 88" fill="none" stroke="#FFF7E5" stroke-width="12"/>
    </g>
    <path d="M208 32l3 16 16 3-16 3-3 16-3-16-16-3 16-3z" fill="#FFF7E5" stroke="${LINE}" stroke-width="7" stroke-linejoin="round"/>${T}`,
  sleepy: `${H}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M168 40C114 40 66 82 66 137C66 191 113 222 161 222C186 222 208 211 222 191C186 206 127 189 110 139C98 103 121 64 168 40Z" fill="#FFE6A8" stroke="${LINE}" stroke-width="15"/>
      <path d="M187 68l4 20 20 4-20 4-4 20-4-20-20-4 20-4z" fill="#FFF7E5" stroke="${LINE}" stroke-width="7"/>
      <circle cx="213" cy="131" r="5" fill="#FFC5D9"/>
    </g>${T}`,
  curious: `${H}
    <g stroke-linecap="round" stroke-linejoin="round">
      <path d="M84 170L56 224L116 186Z" fill="#CFEAFF" stroke="${LINE}" stroke-width="15"/>
      <circle cx="128" cy="111" r="78" fill="#CFEAFF" stroke="${LINE}" stroke-width="15"/>
      <path d="M101 96C101 63 161 60 161 102C161 126 128 131 128 153" fill="none" stroke="${LINE}" stroke-width="16"/>
      <circle cx="128" cy="179" r="10" fill="${LINE}"/>
    </g>${T}`,
  shy: `${H}
    <ellipse cx="128" cy="138" rx="93" ry="49" fill="#FFD0DE" stroke="${LINE}" stroke-width="15"/>
    <g fill="none" stroke="#E389A7" stroke-width="13" stroke-linecap="round">
      <path d="M76 121L57 166M104 116L85 161M132 111L113 156"/>
      <path d="M143 111L162 156M171 116L190 161M199 121L218 166"/>
    </g>${T}`,
}

for (const [k, svg] of Object.entries(icons)) {
  writeFileSync(join(dir, `emotion-${k}.svg`), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(join(dir, `emotion-${k}.png`))
  console.log('emotion-' + k)
}

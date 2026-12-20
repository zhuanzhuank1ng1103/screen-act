// V2「奶白软团」猫团 · 新版（奶白软团里的软猫猫）
// 保留：奶白 + 棕描边 + 最简单的软团比例；仍是一只猫：三角耳、粉内耳、小鼻子、胡须、卷尾巴、小爪。
// 8 表情 + 5 blink。生成 256×256 SVG/PNG 并覆盖 companion-cat-*。
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const dir = path.join(process.cwd(), 'lib', 'overlay', 'assets')
const W = 100, H = 100
const INK = '#6A5548', EINK = '#32231E', CREAM = '#FFF9EF', PINK = '#FFD0DA'
const defs = `<defs><radialGradient id="eye" cx=".38" cy=".28" r=".9"><stop offset="0" stop-color="#4A3328"/><stop offset="1" stop-color="#2C1B15"/></radialGradient></defs>`

/* —— 身体：头耳一体的软团 + 小爪垫 + 卷尾巴 —— */
const earInner = `<path d="M25 16.5C23 20 22.5 25 23.5 31C27 29.2 31.5 29.2 36 30.5C33 25 29 19.5 25 16.5Z" fill="${PINK}"/><path d="M75 16.5C77 20 77.5 25 76.5 31C73 29.2 68.5 29.2 64 30.5C67 25 71 19.5 75 16.5Z" fill="${PINK}"/>`
const paws = `<ellipse cx="34" cy="91" rx="10.2" ry="5" fill="${CREAM}" stroke="${INK}" stroke-width="2.6"/><ellipse cx="66" cy="91" rx="10.2" ry="5" fill="${CREAM}" stroke="${INK}" stroke-width="2.6"/><path d="M31 94.5v2M37 94.5v2M63 94.5v2M69 94.5v2" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round" opacity=".65"/>`
const tail = `<path d="M77 79C93 85 102 71 96 59C91 49 79 51 77 60C76 67 84 71 90 68C94 66 94 61 91 59" fill="none" stroke="${INK}" stroke-width="5.6" stroke-linecap="round"/><path d="M86 61C89 63 89 67 85 68" fill="none" stroke="#FFF3D9" stroke-width="2" stroke-linecap="round" opacity=".9"/>`
const bodyPath = `M50 30C46 30 42 31 38 33C34 26 28 18 24 15C20 13 17 16 17 21C16 25 17 30 19 36C11 45 7 58 9 68C11 82 27 94 50 94C73 94 89 82 91 68C93 58 89 45 81 36C83 30 84 25 83 21C83 16 80 13 76 15C72 18 66 26 62 33C58 31 54 30 50 30Z`
const body = `<g data-part="body">${paws}${tail}<path d="${bodyPath}" fill="${CREAM}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>${earInner}</g>`

/* —— 共用小五官：鼻 + 腮红 + 胡须 —— */
const nose = `<path d="M48 57.8Q50 56.7 52 57.8Q50.7 61 48 57.8Z" fill="#EEA9BA"/><path d="M50 61v1" stroke="${EINK}" stroke-width="1.3" stroke-linecap="round"/>`
const blush = `<ellipse cx="24.5" cy="61.5" rx="4.8" ry="2.7" fill="#F4A5B6" opacity=".36"/><ellipse cx="75.5" cy="61.5" rx="4.8" ry="2.7" fill="#F4A5B6" opacity=".36"/>`
const whisker = `<g fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round" opacity=".55"><path d="M21 57.8L14.5 56.8M21 61.4L14.5 61.8M79 57.8L85.5 56.8M79 61.4L85.5 61.8"/></g>`
const mouthW = `<path d="M45.2 62.6Q47.6 66 50 62.8Q52.4 66 54.8 62.6" fill="none" stroke="${EINK}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`

const cx = [37.3, 62.7], ey = 51.5
function eyeOpen(rx = 4.2, ry = 5.4, shift = '') {
  return `<g transform="${shift}">${cx.map((x) => `<ellipse cx="${x}" cy="${ey}" rx="${rx}" ry="${ry}" fill="url(#eye)"/><circle cx="${x - 1.7}" cy="${ey - 1.9}" r="1.15" fill="#FFF7E5" opacity=".9"/>`).join('')}</g>`
}
const eyeHappy = `<path d="M28.3 53.5Q37 44.5 45.7 53.5M54.3 53.5Q63 44.5 71.7 53.5" fill="none" stroke="${EINK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`
const eyeGrateful = `<path d="M28.3 50.5Q37 57.5 45.7 50.5M54.3 50.5Q63 57.5 71.7 50.5" fill="none" stroke="${EINK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`
function eyeBlink(ry) { return `<ellipse cx="37.3" cy="${ey}" rx="4.2" ry="${ry}" fill="url(#eye)"/><ellipse cx="62.7" cy="${ey}" rx="4.2" ry="${ry}" fill="url(#eye)"/>` }
const eyeClosed = `<path d="M32.3 52.5Q37.3 56 42.3 52.5M57.7 52.5Q62.7 56 67.7 52.5" fill="none" stroke="${EINK}" stroke-width="2.4" stroke-linecap="round"/>`

const face = (eyes, mouth) => `<g data-part="face">${eyes}${nose}${mouth}${blush}${whisker}</g>`
const faces = {
  neutral: face(eyeOpen(), mouthW),
  happy: face(eyeHappy, `<path d="M41.8 62.2Q50 73.5 58.2 62.2" fill="none" stroke="${EINK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`),
  thinking: face(eyeOpen(4.2, 5.4, 'translate(3.5 -2.5)'), `<path d="M45.2 65.2Q50 64.2 54.8 63.2" fill="none" stroke="${EINK}" stroke-width="2.1" stroke-linecap="round"/>`),
  surprised: face(`<ellipse cx="37.3" cy="${ey}" rx="5.2" ry="6.4" fill="url(#eye)"/><ellipse cx="62.7" cy="${ey}" rx="5.2" ry="6.4" fill="url(#eye)"/>`, `<ellipse cx="50" cy="65" rx="3.3" ry="4.2" fill="${EINK}"/>`),
  grateful: face(eyeGrateful, mouthW),
  sleepy: face(`<path d="M33.3 50.7Q37.3 49.8 41.3 50.7Q40.8 56.3 37.3 56.3Q33.8 56.3 33.3 50.7Z" fill="url(#eye)"/><path d="M58.7 50.7Q62.7 49.8 66.7 50.7Q66.2 56.3 62.7 56.3Q59.2 56.3 58.7 50.7Z" fill="url(#eye)"/><circle cx="35.3" cy="54" r=".95" fill="#FFF7E5" opacity=".8"/><circle cx="60.7" cy="54" r=".95" fill="#FFF7E5" opacity=".8"/>`, `<ellipse cx="50" cy="64.7" rx="2.2" ry="3" fill="${EINK}"/>`),
  curious: face(`<ellipse cx="37.3" cy="${ey}" rx="4.4" ry="5.6" fill="url(#eye)"/><ellipse cx="62.7" cy="${ey}" rx="4.4" ry="5.6" fill="url(#eye)"/><path d="M36 48.4l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7zM61 48.4l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z" fill="#FFF7E5"/>`, `<ellipse cx="50" cy="64.5" rx="2.1" ry="2.9" fill="${EINK}"/>`),
  shy: face(`<path d="M33.4 47.1L40.6 51.5L33.4 55.9M66.6 47.1L59.4 51.5L66.6 55.9" fill="none" stroke="${EINK}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>` + '<ellipse cx="24.5" cy="59.5" rx="4.8" ry="2.9" fill="#F4A5B6" opacity=".56"/><ellipse cx="75.5" cy="59.5" rx="4.8" ry="2.9" fill="#F4A5B6" opacity=".56"/>', mouthW),
  blink1: face(eyeBlink(4), mouthW),
  blink2: face(eyeBlink(2.7), mouthW),
  blink3: face(eyeBlink(1.4), mouthW),
  blinkhalf: face(eyeBlink(2.4), mouthW),
  blinkclosed: face(eyeClosed, mouthW),
}

for (const [mood, f] of Object.entries(faces)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="256" height="256">${defs}<g transform="translate(50 50) scale(0.92) translate(-50 -50)">${body}${f}</g></svg>`
  fs.writeFileSync(path.join(dir, `companion-cat-${mood}.svg`), svg)
  await sharp(Buffer.from(svg), { density: 144 }).resize(256, 256).png().toFile(path.join(dir, `companion-cat-${mood}.png`))
  console.log('cat v9 ' + mood)
}

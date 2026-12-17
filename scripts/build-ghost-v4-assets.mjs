import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const defs=`<defs><radialGradient id="soft" cx="0.37" cy="0.25" r="0.8"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".72"/><stop offset=".55" stop-color="#FFFFFF" stop-opacity=".3"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs>`;
const body=`<g data-part="body"><path d="M50 15C30 15 18 31 18 52L18 78C18 84 22 87 26 85C29 89 35 90 39 86C42 91 48 92 52 87C55 92 61 93 65 88C68 91 73 91 76 86C82 88 83 82 82 78L82 52C82 31 70 15 50 15Z" fill="#2FA35A" stroke="#5B4638" stroke-width="2.8" stroke-linejoin="round"/><ellipse cx="40" cy="38" rx="27" ry="22" fill="url(#soft)"/></g>`;
const spark=`<g data-part="spark" opacity=".9"><path d="M82 25L84 30L89 32L84 34L82 39L80 34L75 32L80 30Z" fill="#FFF2A8" stroke="#C9A96A" stroke-width="1.2" stroke-linejoin="round"/><circle cx="17" cy="73" r="1.8" fill="#FFF2A8"/><circle cx="20" cy="68" r="1" fill="#FFF2A8"/></g>`;
const eyeDot=`<circle cx="37" cy="50" r="2.8" fill="#3F2B23"/><circle cx="63" cy="50" r="2.8" fill="#3F2B23"/>`;
const eyeHappy=`<path d="M30 51Q37 44 44 51M56 51Q63 44 70 51" fill="none" stroke="#3F2B23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyeGrateful=`<path d="M30 50Q37 56 44 50M56 50Q63 56 70 50" fill="none" stroke="#3F2B23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyeThink=`<g transform="translate(3 -2)">${eyeDot}</g>`;
const eyeSurprise=`<circle cx="36" cy="49" r="3.2" fill="#3F2B23"/><circle cx="64" cy="49" r="3.2" fill="#3F2B23"/>`;
const mouthW=`<path d="M45 62Q47.5 66 50 62Q52.5 66 55 62" fill="none" stroke="#3F2B23" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
const E={neutral:eyeDot,happy:eyeHappy,joyful:eyeHappy,thinking:eyeThink,surprised:eyeSurprise,grateful:eyeGrateful};
const M={neutral:mouthW,happy:`<path d="M42 61Q50 72 58 61" fill="none" stroke="#3F2B23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,joyful:`<path d="M42 61Q50 73 58 61Z" fill="#3F2B23"/>`,thinking:`<path d="M44 64Q50 65 56 62" fill="none" stroke="#3F2B23" stroke-width="2.2" stroke-linecap="round"/>`,surprised:`<ellipse cx="50" cy="64" rx="3.3" ry="4.2" fill="#3F2B23"/>`,grateful:mouthW};
for(const [mood] of Object.entries(E)){ const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">'+defs+'<g transform="rotate(-4 50 50) translate(50 50) scale(0.92) translate(-50 -50)">'+body+'<g data-part="face">'+E[mood]+M[mood]+'</g>'+spark+'</g></svg>'; fs.writeFileSync(`${dir}/companion-ghost-${mood}.svg`,svg); await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-ghost-${mood}.png`); }
for(const m of ['neutral','happy','joyful']) await sharp(`${dir}/companion-ghost-${m}.png`).resize(384,384).png().toFile(`bench/_187_ghost_v4_${m}.png`);
console.log('ghost v4 generated');
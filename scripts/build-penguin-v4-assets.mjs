import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const defs=`<defs><radialGradient id="soft" cx="0.37" cy="0.25" r="0.8"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".72"/><stop offset=".55" stop-color="#FFFFFF" stop-opacity=".3"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs>`;
const body=`<g data-part="body"><ellipse cx="32" cy="96" rx="12" ry="4.5" fill="#FFB13B" stroke="#8F5521" stroke-width="2"/><ellipse cx="68" cy="96" rx="12" ry="4.5" fill="#FFB13B" stroke="#8F5521" stroke-width="2"/><ellipse cx="15" cy="58" rx="6.5" ry="18" transform="rotate(18 15 58)" fill="#2FA35A" stroke="#5B4638" stroke-width="2.6"/><ellipse cx="85" cy="58" rx="6.5" ry="18" transform="rotate(-18 85 58)" fill="#2FA35A" stroke="#5B4638" stroke-width="2.6"/><ellipse cx="50" cy="53" rx="32" ry="35" fill="#2FA35A" stroke="#5B4638" stroke-width="2.8"/><ellipse cx="50" cy="57" rx="24" ry="27" fill="#FFFDF5"/><ellipse cx="42" cy="31" rx="22" ry="11" fill="url(#soft)"/></g>`;
const eyeDot=`<circle cx="38" cy="49" r="2.7" fill="#3F2B23"/><circle cx="62" cy="49" r="2.7" fill="#3F2B23"/>`;
const eyeHappy=`<path d="M31 51Q38 44 45 51M55 51Q62 44 69 51" fill="none" stroke="#3F2B23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyeThink=`<g transform="translate(3 -2)">${eyeDot}</g>`;
const eyeSurprise=`<circle cx="37" cy="48" r="3.2" fill="#3F2B23"/><circle cx="63" cy="48" r="3.2" fill="#3F2B23"/>`;
const eyeGrateful=`<path d="M31 49Q38 55 45 49M55 49Q62 55 69 49" fill="none" stroke="#3F2B23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const beakClosed=`<path d="M44 57Q50 53 56 57Q53 64 50 66Q47 64 44 57Z" fill="#FFB13B" stroke="#8F5521" stroke-width="1.5" stroke-linejoin="round"/>`;
const beakSmall=`<path d="M45 58Q50 55 55 58Q52 63 50 64Q48 63 45 58Z" fill="#FFB13B" stroke="#8F5521" stroke-width="1.5" stroke-linejoin="round"/>`;
const beakOpen=`<path d="M43 57Q50 52 57 57Q56 68 50 71Q44 68 43 57Z" fill="#FF8C2E" stroke="#8F5521" stroke-width="1.5" stroke-linejoin="round"/><path d="M45 62Q50 65 55 62Q54 69 50 71Q46 69 45 62Z" fill="#4A1B2D"/>`;
const E={neutral:eyeDot,happy:eyeHappy,joyful:eyeHappy,thinking:eyeThink,surprised:eyeSurprise,grateful:eyeGrateful};
const B={neutral:beakClosed,happy:beakOpen,joyful:beakOpen,thinking:beakSmall,surprised:beakOpen,grateful:beakSmall};
for(const [mood] of Object.entries(E)){ const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">'+defs+'<g transform="translate(50 50) scale(0.9) translate(-50 -50)">'+body+'<g data-part="face">'+E[mood]+B[mood]+'</g></g></svg>'; fs.writeFileSync(`${dir}/companion-penguin-${mood}.svg`,svg); await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-penguin-${mood}.png`); }
for(const m of ['neutral','happy','joyful']) await sharp(`${dir}/companion-penguin-${m}.png`).resize(384,384).png().toFile(`bench/_188_penguin_v4_${m}.png`);
console.log('penguin v4 generated');
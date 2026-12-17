import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body=`<g data-part="body"><path d="M50 15C30 15 18 31 18 52L18 78C18 84 22 87 26 85C29 89 35 90 39 86C42 91 48 92 52 87C55 92 61 93 65 88C68 91 73 91 76 86C82 88 83 82 82 78L82 52C82 31 70 15 50 15Z" fill="#2FA35A" stroke="#2FA35A" stroke-width="6.5" stroke-linejoin="round"/></g>`;
const eyesGoogly=`<g><ellipse cx="37" cy="49" rx="2.6" ry="3.2" fill="#17251D"/><ellipse cx="63" cy="49" rx="2.6" ry="3.2" fill="#17251D"/><circle cx="36.2" cy="47.9" r="0.9" fill="#FFFFFF"/><circle cx="62.2" cy="47.9" r="0.9" fill="#FFFFFF"/></g>`;
const eyesHappy=`<path d="M30 51Q37 43 44 51M56 51Q63 43 70 51" fill="none" stroke="#17251D" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyesGrateful=`<path d="M30 50Q37 56 44 50M56 50Q63 56 70 50" fill="none" stroke="#17251D" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyesThink=`<ellipse cx="39" cy="48" rx="2.6" ry="3.2" fill="#17251D"/><ellipse cx="65" cy="48" rx="2.6" ry="3.2" fill="#17251D"/><circle cx="38.2" cy="46.9" r="0.9" fill="#FFFFFF"/><circle cx="64.2" cy="46.9" r="0.9" fill="#FFFFFF"/>`;
const eyesSurprise=`<ellipse cx="36" cy="47" rx="3.4" ry="4.2" fill="#17251D"/><ellipse cx="64" cy="47" rx="3.4" ry="4.2" fill="#17251D"/><circle cx="35" cy="45.5" r="1.2" fill="#FFFFFF"/><circle cx="63" cy="45.5" r="1.2" fill="#FFFFFF"/>`;
const mouth={neutral:`<path d="M45 61Q47.5 65 50 61Q52.5 65 55 61" fill="none" stroke="#17251D" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`,happy:`<path d="M42 60Q50 72 58 60" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,joyful:`<path d="M42 60Q50 73 58 60Z" fill="#311B2A"/>`,thinking:`<path d="M44 64Q50 66 56 61" fill="none" stroke="#17251D" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`,surprised:`<ellipse cx="50" cy="63" rx="3.5" ry="4.3" fill="#311B2A"/>`,grateful:`<path d="M45 61Q48 66 50 62Q52 66 55 61" fill="none" stroke="#17251D" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`};
const E={neutral:eyesGoogly,happy:eyesHappy,joyful:eyesHappy,thinking:eyesThink,surprised:eyesSurprise,grateful:eyesGrateful};
for(const [mood,ee] of Object.entries(E)){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="rotate(-4 50 50) translate(50 50) scale(0.92) translate(-50 -50)">'+body+'<g data-part="face">'+ee+mouth[mood]+'</g></g></svg>';
 fs.writeFileSync(`${dir}/companion-ghost-${mood}.svg`,svg);
 await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-ghost-${mood}.png`);
}
for(const m of ['neutral','happy','thinking','surprised']) await sharp(`${dir}/companion-ghost-${m}.png`).resize(384,384).png().toFile(`bench/_183_ghost_v3_${m}.png`);
console.log('ghost v3 done');
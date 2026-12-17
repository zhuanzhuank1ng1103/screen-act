import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body=`<g data-part="body"><path d="M50 15C31 15 18 28 17 48C16 58 17 68 13 82C19 80 23 82 26 88C31 91 38 90 41 85C45 92 53 94 58 87C63 93 71 92 75 85C81 88 86 82 88 76C84 66 84 55 82 45C80 27 68 15 50 15Z" fill="#FFF9EF" stroke="#6A5548" stroke-width="2.6" stroke-linejoin="round"/></g>`;
const eyeNeutral=`<ellipse cx="36" cy="51" rx="3.5" ry="4.6" fill="#32231E"/><ellipse cx="64" cy="51" rx="3.5" ry="4.6" fill="#32231E"/>`;
const eyeHappy=`<path d="M29 53Q36 44 43 53M57 53Q64 44 71 53" fill="none" stroke="#32231E" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyeGrateful=`<path d="M29 51Q36 58 43 51M57 51Q64 58 71 51" fill="none" stroke="#32231E" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const eyeThink=`<g transform="translate(3.5 -2.5)"><ellipse cx="36" cy="51" rx="3.5" ry="4.6" fill="#32231E"/><ellipse cx="64" cy="51" rx="3.5" ry="4.6" fill="#32231E"/></g>`;
const eyeSurprise=`<ellipse cx="35.5" cy="50.5" rx="4.7" ry="5.8" fill="#32231E"/><ellipse cx="64.5" cy="50.5" rx="4.7" ry="5.8" fill="#32231E"/>`;
const mouthW=`<path d="M46 65Q48 68 50 65Q52 68 54 65" fill="none" stroke="#32231E" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`;
const E={neutral:eyeNeutral,happy:eyeHappy,joyful:eyeHappy,thinking:eyeThink,surprised:eyeSurprise,grateful:eyeGrateful};
const M={neutral:mouthW,happy:`<path d="M42 64Q50 74 58 64" fill="none" stroke="#32231E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,joyful:`<path d="M42 64Q50 75 58 64Z" fill="#32231E"/>`,thinking:`<path d="M45 67Q50 66 55 65" fill="none" stroke="#32231E" stroke-width="2.1" stroke-linecap="round"/>`,surprised:`<ellipse cx="50" cy="67" rx="3.3" ry="4.2" fill="#32231E"/>`,grateful:mouthW};
for(const [mood] of Object.entries(E)){ const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="rotate(-7 50 50) translate(50 50) scale(0.92) translate(-50 -50)">'+body+'<g data-part="face">'+E[mood]+M[mood]+'</g></g></svg>'; fs.writeFileSync(`${dir}/companion-ghost-${mood}.svg`,svg); await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-ghost-${mood}.png`); }
for(const m of ['neutral','happy','joyful','thinking','surprised']) await sharp(`${dir}/companion-ghost-${m}.png`).resize(384,384).png().toFile(`bench/_194_ghost_v6_${m}.png`);
console.log('ghost v6 generated');
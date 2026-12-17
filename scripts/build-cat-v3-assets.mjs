import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body=`<g data-part="body"><path d="M84 79C94 81 98 68 91 64C86 62 84 69 89 71" fill="none" stroke="#2FA35A" stroke-width="6" stroke-linecap="round"/><path d="M50 24C42 24 35 21 30 16C26 12 21 15 21 22C13 31 9 46 10 61C11 80 28 94 50 94C72 94 89 80 90 61C91 46 87 31 79 22C79 15 74 12 70 16C65 21 58 24 50 24Z" fill="#2FA35A" stroke="#2FA35A" stroke-width="6.5" stroke-linejoin="round"/><ellipse cx="34" cy="94" rx="10" ry="4.5" fill="#2FA35A"/><ellipse cx="66" cy="94" rx="10" ry="4.5" fill="#2FA35A"/></g>`;
const eyesSmall=`<circle cx="38" cy="52" r="2.9" fill="#17251D"/><circle cx="62" cy="52" r="2.9" fill="#17251D"/><circle cx="37.2" cy="51" r="0.85" fill="#FFFFFF"/><circle cx="61.2" cy="51" r="0.85" fill="#FFFFFF"/>`;
const set={
 neutral:{eyes:eyesSmall,mouth:`<path d="M45 61Q47.5 64.5 50 61Q52.5 64.5 55 61" fill="none" stroke="#17251D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`},
 happy:{eyes:`<path d="M32 53Q38 45 44 53M56 53Q62 45 68 53" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,mouth:`<path d="M41 61Q50 72 59 61" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`},
 joyful:{eyes:`<path d="M32 53Q38 45 44 53M56 53Q62 45 68 53" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,mouth:`<path d="M41 60Q50 74 59 60Z" fill="#3A1B28"/>`},
 thinking:{eyes:`<circle cx="41" cy="50" r="2.9" fill="#17251D"/><circle cx="65" cy="50" r="2.9" fill="#17251D"/><circle cx="40.2" cy="49" r="0.85" fill="#FFFFFF"/><circle cx="64.2" cy="49" r="0.85" fill="#FFFFFF"/>`,mouth:`<path d="M43 64Q49 65 55 61" fill="none" stroke="#17251D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`},
 surprised:{eyes:`<circle cx="38" cy="51" r="3.4" fill="#17251D"/><circle cx="62" cy="51" r="3.4" fill="#17251D"/><circle cx="37" cy="50" r="1" fill="#FFFFFF"/><circle cx="61" cy="50" r="1" fill="#FFFFFF"/>`,mouth:`<ellipse cx="50" cy="63" rx="3.5" ry="4.2" fill="#3A1B28"/>`},
 grateful:{eyes:`<path d="M32 51Q38 56 44 51M56 51Q62 56 68 51" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,mouth:`<path d="M45 61Q47.5 65 50 61Q52.5 65 55 61" fill="none" stroke="#17251D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`}
};
for(const [mood,f] of Object.entries(set)){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="translate(50 50) scale(0.9) translate(-50 -50)">'+body+'<g data-part="face">'+f.eyes+f.mouth+'</g></g></svg>';
 fs.writeFileSync(`${dir}/companion-cat-${mood}.svg`,svg);
 await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-cat-${mood}.png`);
}
for(const m of ['neutral','happy','joyful','thinking','surprised','grateful']) await sharp(`${dir}/companion-cat-${m}.png`).resize(384,384).png().toFile(`bench/_182_cat_v3_${m}.png`);
console.log('cat v3 done');
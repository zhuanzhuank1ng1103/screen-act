import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body=`<g data-part="body"><path d="M50 17C46 17 42 16 39 13L30 4C28 2 24 3 24 7L25 34C15 42 10 52 10 64C10 80 26 93 50 93C74 93 90 80 90 64C90 52 85 42 75 34L76 7C76 3 72 2 70 4L61 13C58 16 54 17 50 17Z" fill="#2FA35A" stroke="#2FA35A" stroke-width="7" stroke-linejoin="round"/>
<path d="M31 25C29 18 28 14 29 12C31 14 35 19 37 24C34 25 32 25 31 25Z" fill="#FFB5CA"/><path d="M69 25C71 18 72 14 71 12C69 14 65 19 63 24C66 25 68 25 69 25Z" fill="#FFB5CA"/>
<path d="M44 24Q45 28 45 32M50 22Q50 27 50 31M56 24Q55 28 55 32" fill="none" stroke="#1B6A44" stroke-width="2.8" stroke-linecap="round" opacity=".42"/></g>`;
const cheeks=`<ellipse cx="24.5" cy="68" rx="7.5" ry="4.4" fill="#FF9BC0" opacity=".9"/><ellipse cx="75.5" cy="68" rx="7.5" ry="4.4" fill="#FF9BC0" opacity=".9"/><path d="M33 63L17 59M34 68L15 68M34 73L19 79M67 63L83 59M66 68L85 68M66 73L81 79" fill="none" stroke="#173B2B" stroke-width="1.8" stroke-linecap="round" opacity=".62"/><path d="M47.5 58Q50 56.5 52.5 58Q51.5 62 50 63.5Q48.5 62 47.5 58Z" fill="#F783A5"/><path d="M50 63.5L50 66.5" fill="none" stroke="#1D2B23" stroke-width="1.8" stroke-linecap="round"/>`;
const eyesOpen=`<g><circle cx="35" cy="49" r="7.2" fill="#17251D"/><circle cx="65" cy="49" r="7.2" fill="#17251D"/><circle cx="32.6" cy="46.2" r="2.25" fill="#FFFFFF"/><circle cx="62.6" cy="46.2" r="2.25" fill="#FFFFFF"/><circle cx="37.4" cy="52.5" r="1.15" fill="#FFFFFF" opacity=".9"/><circle cx="67.4" cy="52.5" r="1.15" fill="#FFFFFF" opacity=".9"/></g>`;
const mouths={neutral:`<path d="M43 68Q46.5 72 50 68Q53.5 72 57 68" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,happy:`<path d="M39 68Q50 82 61 68" fill="none" stroke="#1D2B23" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>`,joyful:`<path d="M38 66Q50 84 62 66Z" fill="#4A1E2E"/>`,thinking:`<path d="M41 70Q50 74 59 67" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,surprised:`<ellipse cx="50" cy="71" rx="5.2" ry="6.2" fill="#4A1E2E"/>`,grateful:`<path d="M41 66Q46 72 50 66Q54 72 59 66" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`};
const faces={
 neutral:{eyes:eyesOpen,mouth:mouths.neutral},
 happy:{eyes:`<path d="M27 50Q35 38 43 50M57 50Q65 38 73 50" fill="none" stroke="#17251D" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,mouth:mouths.happy},
 joyful:{eyes:eyesOpen,mouth:mouths.joyful},
 thinking:{eyes:`<g><circle cx="38" cy="46" r="7.2" fill="#17251D"/><circle cx="68" cy="46" r="7.2" fill="#17251D"/><circle cx="35.6" cy="43.2" r="2.25" fill="#FFFFFF"/><circle cx="65.6" cy="43.2" r="2.25" fill="#FFFFFF"/><circle cx="40.4" cy="49.5" r="1.15" fill="#FFFFFF" opacity=".9"/><circle cx="70.4" cy="49.5" r="1.15" fill="#FFFFFF" opacity=".9"/></g>`,mouth:mouths.thinking},
 surprised:{eyes:`<g><circle cx="35" cy="48" r="8.2" fill="#17251D"/><circle cx="65" cy="48" r="8.2" fill="#17251D"/><circle cx="32.5" cy="45" r="2.6" fill="#FFFFFF"/><circle cx="62.5" cy="45" r="2.6" fill="#FFFFFF"/></g>`,mouth:mouths.surprised},
 grateful:{eyes:`<path d="M27 48Q35 56 43 48M57 48Q65 56 73 48" fill="none" stroke="#17251D" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,mouth:mouths.grateful}
};
for(const mood of Object.keys(faces)){
 const f=faces[mood];
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="translate(50 50) scale(0.92) translate(-50 -50)">'+body+'<g data-part="face">'+f.eyes+f.mouth+cheeks+'</g></g></svg>';
 fs.writeFileSync(`${dir}/companion-cat-${mood}.svg`,svg);
 await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-cat-${mood}.png`);
}
await sharp(`${dir}/companion-cat-neutral.png`).resize(384,384).png().toFile('bench/_174_cat_v2_neutral.png');
await sharp(`${dir}/companion-cat-happy.png`).resize(384,384).png().toFile('bench/_174_cat_v2_happy.png');
await sharp(`${dir}/companion-cat-joyful.png`).resize(384,384).png().toFile('bench/_174_cat_v2_joyful.png');
console.log('cat v2 generated');
import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const eyesOpen=`<g><circle cx="35" cy="49" r="7.2" fill="#17251D"/><circle cx="65" cy="49" r="7.2" fill="#17251D"/><circle cx="32.6" cy="46.2" r="2.25" fill="#FFFFFF"/><circle cx="62.6" cy="46.2" r="2.25" fill="#FFFFFF"/><circle cx="37.4" cy="52.5" r="1.15" fill="#FFFFFF" opacity=".9"/><circle cx="67.4" cy="52.5" r="1.15" fill="#FFFFFF" opacity=".9"/></g>`;
const mouths={neutral:`<path d="M43 68Q46.5 72 50 68Q53.5 72 57 68" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,happy:`<path d="M39 68Q50 82 61 68" fill="none" stroke="#1D2B23" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>`,joyful:`<path d="M38 66Q50 84 62 66Z" fill="#4A1E2E"/>`,thinking:`<path d="M41 70Q50 74 59 67" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,surprised:`<ellipse cx="50" cy="71" rx="5.2" ry="6.2" fill="#4A1E2E"/>`,grateful:`<path d="M41 66Q46 72 50 66Q54 72 59 66" fill="none" stroke="#1D2B23" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`};
const eyes={
 neutral:eyesOpen,
 happy:`<path d="M27 50Q35 38 43 50M57 50Q65 38 73 50" fill="none" stroke="#17251D" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,
 joyful:eyesOpen,
 thinking:`<g><circle cx="38" cy="46" r="7.2" fill="#17251D"/><circle cx="68" cy="46" r="7.2" fill="#17251D"/><circle cx="35.6" cy="43.2" r="2.25" fill="#FFFFFF"/><circle cx="65.6" cy="43.2" r="2.25" fill="#FFFFFF"/><circle cx="40.4" cy="49.5" r="1.15" fill="#FFFFFF" opacity=".9"/><circle cx="70.4" cy="49.5" r="1.15" fill="#FFFFFF" opacity=".9"/></g>`,
 surprised:`<g><circle cx="35" cy="48" r="8.2" fill="#17251D"/><circle cx="65" cy="48" r="8.2" fill="#17251D"/><circle cx="32.5" cy="45" r="2.6" fill="#FFFFFF"/><circle cx="62.5" cy="45" r="2.6" fill="#FFFFFF"/></g>`,
 grateful:`<path d="M27 48Q35 56 43 48M57 48Q65 56 73 48" fill="none" stroke="#17251D" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`
};
const cheeks=`<ellipse cx="24.5" cy="68" rx="7.5" ry="4.4" fill="#FF9BC0" opacity=".9"/><ellipse cx="75.5" cy="68" rx="7.5" ry="4.4" fill="#FF9BC0" opacity=".9"/><path d="M33 63L17 59M34 68L15 68M34 73L19 79M67 63L83 59M66 68L85 68M66 73L81 79" fill="none" stroke="#173B2B" stroke-width="1.8" stroke-linecap="round" opacity=".62"/><path d="M47.5 58Q50 56.5 52.5 58Q51.5 62 50 63.5Q48.5 62 47.5 58Z" fill="#F783A5"/><path d="M50 63.5L50 66.5" fill="none" stroke="#1D2B23" stroke-width="1.8" stroke-linecap="round"/>`;
const shapes={
 ghost:`<g data-part="body"><path d="M50 16C30 16 18 32 18 52L18 79C18 84 22 87 26 85C29 89 35 90 39 86C42 91 48 92 52 87C55 92 61 93 65 88C68 91 73 91 76 86C82 88 83 82 82 78L82 52C82 32 70 16 50 16Z" fill="#2FA35A" stroke="#2FA35A" stroke-width="7" stroke-linejoin="round"/><ellipse cx="14" cy="59" rx="6" ry="9" transform="rotate(18 14 59)" fill="#2FA35A" stroke="#2FA35A" stroke-width="7"/><ellipse cx="86" cy="59" rx="6" ry="9" transform="rotate(-18 86 59)" fill="#2FA35A" stroke="#2FA35A" stroke-width="7"/></g>`,
 bunny:`<g data-part="body"><ellipse cx="33" cy="35" rx="10.5" ry="28" transform="rotate(-12 33 35)" fill="#2FA35A" stroke="#2FA35A" stroke-width="7"/><ellipse cx="67" cy="35" rx="10.5" ry="28" transform="rotate(12 67 35)" fill="#2FA35A" stroke="#2FA35A" stroke-width="7"/><circle cx="50" cy="65" r="32" fill="#2FA35A" stroke="#2FA35A" stroke-width="7"/><ellipse cx="33.5" cy="35" rx="4.4" ry="19" transform="rotate(-12 33.5 35)" fill="#FFB5CA"/><ellipse cx="66.5" cy="35" rx="4.4" ry="19" transform="rotate(12 66.5 35)" fill="#FFB5CA"/></g>`
};
for(const [shape,body] of Object.entries(shapes)){
 for(const mood of ['neutral','happy','joyful','thinking','surprised','grateful']){
  const face=`<g data-part="face"${shape==='bunny'?' transform="translate(0 7)"':''}>${eyes[mood]}${mouths[mood]}${shape==="ghost" ? cheeks.replace(/<path d="M33 63[^>]*>/, "") : cheeks}</g>`;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="translate(50 50) scale(0.92) translate(-50 -50)">'+body+face+'</g></svg>';
  fs.writeFileSync(`${dir}/companion-${shape}-${mood}.svg`,svg);
  await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-${shape}-${mood}.png`);
 }
 await sharp(`${dir}/companion-${shape}-neutral.png`).resize(384,384).png().toFile(`bench/_176_${shape}_v1_neutral.png`);
 console.log(shape,'generated');
}
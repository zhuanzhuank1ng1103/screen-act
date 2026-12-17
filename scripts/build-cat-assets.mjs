import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body='<g data-part="body"><path d="M50 24 C43 24 38 22 33 13 C31 10 27 11 27 15 L27 34 C18 41 14 51 14 61 C14 78 30 90 50 90 C70 90 86 78 86 61 C86 51 82 41 73 34 L73 15 C73 11 69 10 67 13 C62 22 57 24 50 24 Z" fill="#2FA35A" stroke="#2FA35A" stroke-width="7" stroke-linejoin="round"/></g>';
const details='<g data-part="cat-details"><path d="M70 56Q76 65 70 69Q64 65 70 56Z" fill="#6EC1FF"/><ellipse cx="33.5" cy="20.5" rx="2.6" ry="4.6" transform="rotate(-18 33.5 20.5)" fill="#6EC1FF" opacity=".9"/><ellipse cx="66.5" cy="20.5" rx="2.6" ry="4.6" transform="rotate(18 66.5 20.5)" fill="#6EC1FF" opacity=".9"/><path d="M47 54Q50 52.2 53 54Q52 58 50 60Q48 58 47 54Z" fill="#F27B9C"/><path d="M50 60L50 65" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" opacity=".8"/><path d="M29 64L14 59M30 69L13 68M31 74L16 79M71 64L86 59M70 69L87 68M69 74L84 79" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" opacity=".6"/></g>';
const moods=['neutral','happy','joyful','thinking','surprised','grateful'];
for(const m of moods){
  let s=fs.readFileSync(`${dir}/companion-star-${m}.svg`,'utf8');
  s=s.replace(/<g data-part="body">[\s\S]*?<\/g>/, body);
  const cut=s.lastIndexOf('</g></svg>');
  s=s.slice(0,cut)+details+s.slice(cut);
  fs.writeFileSync(`${dir}/companion-cat-${m}.svg`,s);
  await sharp(Buffer.from(s),{density:144}).resize(128,128).png().toFile(`${dir}/companion-cat-${m}.png`);
  console.log('cat',m);
}
await sharp(`${dir}/companion-cat-neutral.png`).resize(384,384).png().toFile('bench/_160_cat_neutral_preview.png');
await sharp(`${dir}/companion-cat-happy.png`).resize(384,384).png().toFile('bench/_161_cat_happy_preview.png');
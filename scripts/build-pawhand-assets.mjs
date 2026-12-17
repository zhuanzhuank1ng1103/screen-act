import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const path=`M64 16 C55 16 49 22 47 31 C38 24 27 29 27 40 C27 46 30 50 35 53 C27 57 24 66 28 74 C31 81 38 84 45 83 C45 94 51 104 58 111 L58 116 C58 121 55 124 50 125 L78 125 C73 124 70 121 70 116 L70 111 C77 104 83 94 83 83 C90 84 97 81 100 74 C104 66 101 57 93 53 C98 50 101 46 101 40 C101 29 90 24 81 31 C79 22 73 16 64 16 Z`;
const beans=(fill,stroke)=>`<ellipse cx="40" cy="43" rx="6.2" ry="7.4" fill="${fill}" stroke="${stroke}" stroke-width="1.5" transform="rotate(-18 40 43)"/><ellipse cx="56" cy="35" rx="6.6" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5" transform="rotate(-7 56 35)"/><ellipse cx="74" cy="35" rx="6.6" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5" transform="rotate(7 74 35)"/><ellipse cx="92" cy="43" rx="6.2" ry="7.4" fill="${fill}" stroke="${stroke}" stroke-width="1.5" transform="rotate(18 92 43)"/><path d="M64 58 C53 58 43 67 45 78 C46 86 53 91 60 87 C62 85 66 85 68 87 C75 91 82 86 83 78 C85 67 75 58 64 58 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
const variants={
 white:{a:'#FFFDF7',b:'#F8EAD6',line:'#6A5548',bean:'#FFBCCB',bc:'#B97987',extra:''},
 orange:{a:'#FFD194',b:'#F2AD5B',line:'#71482F',bean:'#FFBAC7',bc:'#A96B76',extra:'<path d="M34 59 Q43 61 49 57M79 59 Q87 60 93 55" fill="none" stroke="#D68B45" stroke-width="2.3" stroke-linecap="round" opacity=".75"/>'},
 tabby:{a:'#D9CCBB',b:'#BAA894',line:'#5B493B',bean:'#FFC3D0',bc:'#9F6E79',extra:'<path d="M29 45 Q34 45 37 49M30 53 Q36 55 41 53M88 45 Q94 45 98 48M87 53 Q93 54 98 52" fill="none" stroke="#7D6A59" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>'},
 cow:{a:'#FFFDF7',b:'#F8EAD6',line:'#584942',bean:'#FFBCCB',bc:'#9A6874',extra:'<path d="M29 45 C30 32 45 24 57 28 C57 40 45 50 34 53 Z" fill="#4B3E38"/>'}
};
for(const [name,v] of Object.entries(variants)){
 const defs=`<defs><linearGradient id="fur" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="${v.a}"/><stop offset="1" stop-color="${v.b}"/></linearGradient></defs>`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="512" height="512">${defs}<path d="${path}" fill="url(#fur)" stroke="${v.line}" stroke-width="3.2" stroke-linejoin="round"/><path d="M58 111 Q64 116 70 111" fill="none" stroke="#C9AF95" stroke-width="1.5" stroke-linecap="round"/>${v.extra}${beans(v.bean,v.bc)}</svg>`;
 fs.writeFileSync(`${dir}/paw-${name}.svg`,svg);
 await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/paw-${name}.png`);
 await sharp(Buffer.from(svg),{density:144}).resize(320,320).png().toFile(`bench/_206_pawhand_${name}.png`);
 if(name==='white'){ fs.writeFileSync(`${dir}/paw-128.svg`,svg); await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/paw-128.png`); await sharp(Buffer.from(svg),{density:144}).resize(48,48).png().toFile(`${dir}/paw-48.png`); }
}
for(const n of ['paw-cream.svg','paw-cream.png','paw-sakura.svg','paw-sakura.png','paw-mint.svg','paw-mint.png','paw-choco.svg','paw-choco.png','paw-shadow.png']) { try{ fs.unlinkSync(`${dir}/${n}`) }catch{} }
console.log('paw hand variants generated');
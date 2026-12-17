import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const base=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
<defs>
<linearGradient id="fur" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="{{FUR0}}"/><stop offset="0.55" stop-color="{{FUR1}}"/><stop offset="1" stop-color="{{FUR2}}"/></linearGradient>
<linearGradient id="pad" x1="0" y1="0" x2="0.15" y2="1"><stop offset="0" stop-color="{{PAD0}}"/><stop offset="1" stop-color="{{PAD1}}"/></linearGradient>
<radialGradient id="shine" cx="0.33" cy="0.25" r="0.85"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.86"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="3.2"/></filter>
<g id="pawshape">
<ellipse cx="20.5" cy="58" rx="11.5" ry="15" transform="rotate(-28 20.5 58)"/>
<ellipse cx="45.5" cy="30" rx="11.5" ry="15" transform="rotate(-10 45.5 30)"/>
<ellipse cx="82.5" cy="30" rx="11.5" ry="15" transform="rotate(10 82.5 30)"/>
<ellipse cx="107.5" cy="58" rx="11.5" ry="15" transform="rotate(28 107.5 58)"/>
<path d="M64 53 C52 53 44 60 42 70 C40 78 34 83 31 90 C25 101 33 111 45 111 C54 111 60 107 64 104 C68 107 74 111 83 111 C95 111 103 101 97 90 C94 83 88 78 86 70 C84 60 76 53 64 53 Z"/>
</g>
</defs>
<use href="#pawshape" fill="#4A2A3A" opacity="0.32" transform="translate(2.8 4.2)" filter="url(#soft)"/>
<use href="#pawshape" fill="url(#fur)" stroke="{{BORDER}}" stroke-width="10" stroke-linejoin="round"/>
<use href="#pawshape" fill="url(#pad)" stroke="{{OUTLINE}}" stroke-width="2.8" stroke-linejoin="round"/>
<use href="#pawshape" fill="url(#shine)" opacity="0.5"/>
<ellipse cx="54" cy="81" rx="12" ry="7" fill="#FFFFFF" opacity="0.46" transform="rotate(-24 54 81)"/>
<ellipse cx="38" cy="28" rx="3.8" ry="6.5" fill="#FFFFFF" opacity="0.7" transform="rotate(-10 38 28)"/>
<ellipse cx="73" cy="28" rx="3.8" ry="6.5" fill="#FFFFFF" opacity="0.55" transform="rotate(10 73 28)"/>
<ellipse cx="15.5" cy="54" rx="2.8" ry="5.6" fill="#FFFFFF" opacity="0.55" transform="rotate(-28 15.5 54)"/>
<ellipse cx="100.5" cy="54" rx="2.8" ry="5.6" fill="#FFFFFF" opacity="0.5" transform="rotate(28 100.5 54)"/>
<path d="M53 38Q56 35 59 38" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" opacity="0.55"/>
</svg>`;
const pal={cream:{FUR0:'#FFFCF6',FUR1:'#FFF1E7',FUR2:'#F9DCCB',PAD0:'#FFC9D8',PAD1:'#F58FB2',OUTLINE:'#EBA7BE',BORDER:'#F0D2DD'},sakura:{FUR0:'#FFF8FB',FUR1:'#FFE5F1',FUR2:'#FFC8DF',PAD0:'#FFD0E2',PAD1:'#F476A8',OUTLINE:'#E993B8',BORDER:'#F2BDD5'},mint:{FUR0:'#F8FFFC',FUR1:'#E3FBF1',FUR2:'#BDEBD9',PAD0:'#C1F7E3',PAD1:'#62D4B1',OUTLINE:'#70CEB1',BORDER:'#B8E6D5'},choco:{FUR0:'#C79F90',FUR1:'#9C7465',FUR2:'#6C4B41',PAD0:'#FFC7D7',PAD1:'#F083A6',OUTLINE:'#531F34',BORDER:'#3D2823'}};
for(const [name,p] of Object.entries(pal)){
 let s=base; for(const [k,v] of Object.entries(p)) s=s.replaceAll('{{'+k+'}}',v);
 fs.writeFileSync(`${dir}/paw-${name}.svg`,s);
 await sharp(Buffer.from(s),{density:144}).resize(256,256).png().toFile(`bench/_173_pawbean_${name}.png`);
 console.log('paw',name);
}
import fs from 'node:fs'; import sharp from 'sharp';
const dir='lib/overlay/assets';
const body=`<g data-part="body"><ellipse cx="32" cy="96" rx="12" ry="4.5" transform="rotate(-8 34 95)" fill="#FFB13B" stroke="#D57B20" stroke-width="1.6"/><ellipse cx="68" cy="96" rx="12" ry="4.5" transform="rotate(8 66 95)" fill="#FFB13B" stroke="#D57B20" stroke-width="1.6"/><ellipse cx="15" cy="58" rx="6.5" ry="18" transform="rotate(18 15 58)" fill="#2FA35A" stroke="#2FA35A" stroke-width="5"/><ellipse cx="85" cy="58" rx="6.5" ry="18" transform="rotate(-18 85 58)" fill="#2FA35A" stroke="#2FA35A" stroke-width="5"/><ellipse cx="50" cy="53" rx="32" ry="35" fill="#2FA35A" stroke="#2FA35A" stroke-width="6.5"/><ellipse cx="50" cy="57" rx="24" ry="27" fill="#F7FFFA"/></g>`;
const blink=`<ellipse cx="38" cy="49" rx="2.5" ry="3.2" fill="#17251D"/><ellipse cx="62" cy="49" rx="2.5" ry="3.2" fill="#17251D"/><circle cx="37.2" cy="47.8" r="0.9" fill="#FFFFFF"/><circle cx="61.2" cy="47.8" r="0.9" fill="#FFFFFF"/>`;
const happy=`<path d="M31 51Q38 43 45 51M55 51Q62 43 69 51" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const think=`<ellipse cx="39" cy="47" rx="2.5" ry="3.2" fill="#17251D"/><ellipse cx="63" cy="47" rx="2.5" ry="3.2" fill="#17251D"/><circle cx="38.2" cy="45.8" r="0.9" fill="#FFFFFF"/><circle cx="62.2" cy="45.8" r="0.9" fill="#FFFFFF"/>`;
const surprise=`<ellipse cx="37" cy="48" rx="3.3" ry="4.2" fill="#17251D"/><ellipse cx="63" cy="48" rx="3.3" ry="4.2" fill="#17251D"/><circle cx="36" cy="46.4" r="1.15" fill="#FFFFFF"/><circle cx="62" cy="46.4" r="1.15" fill="#FFFFFF"/>`;
const grateful=`<path d="M31 49Q38 55 45 49M55 49Q62 55 69 49" fill="none" stroke="#17251D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const beakClosed=`<path d="M44 57Q50 53 56 57Q53 64 50 66Q47 64 44 57Z" fill="#FFB13B" stroke="#D57B20" stroke-width="1.6" stroke-linejoin="round"/>`;
const beakSmall=`<path d="M45 58Q50 55 55 58Q52 63 50 64Q48 63 45 58Z" fill="#FFB13B" stroke="#D57B20" stroke-width="1.6" stroke-linejoin="round"/>`;
const beakOpen=`<path d="M43 57Q50 52 57 57Q56 68 50 71Q44 68 43 57Z" fill="#FF8C2E" stroke="#D57B20" stroke-width="1.6" stroke-linejoin="round"/><path d="M45 62Q50 65 55 62Q54 69 50 71Q46 69 45 62Z" fill="#4A1B2D"/>`;
const faces={neutral:[blink,beakClosed],happy:[happy,beakOpen],joyful:[happy,beakOpen],thinking:[think,beakSmall],surprised:[surprise,beakOpen],grateful:[grateful,beakSmall]};
for(const [mood,parts] of Object.entries(faces)){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><g transform="translate(50 50) scale(0.9) translate(-50 -50)">'+body+'<g data-part="face">'+(mood==='surprised'?parts[0]:parts[0])+parts[1]+'</g></g></svg>';
 fs.writeFileSync(`${dir}/companion-penguin-${mood}.svg`,svg);
 await sharp(Buffer.from(svg),{density:144}).resize(128,128).png().toFile(`${dir}/companion-penguin-${mood}.png`);
}
await sharp(`${dir}/companion-penguin-neutral.png`).resize(384,384).png().toFile('bench/_185_penguin_v1_neutral.png');
await sharp(`${dir}/companion-penguin-happy.png`).resize(384,384).png().toFile('bench/_185_penguin_v1_happy.png');
console.log('penguin v1 generated');
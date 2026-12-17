import fs from 'node:fs'; import sharp from 'sharp';
let cl=fs.readFileSync('client.js','utf8');
const pm=cl.match(/const COMPANION_PALETTES = (\[[\s\S]*?\n    \])/); if(!pm) throw new Error('no palette');
let raw=pm[1].trim(); raw=raw.replace(/,\s*\]\s*$/,' ]');
const P=JSON.parse(raw);
const marker='const COMPANION_PREVIEWS = '; const i=cl.indexOf(marker); const j=cl.indexOf('\n',i); const hadSemi=/;\s*$/.test(cl.slice(i+marker.length,j));
const obj={};
for(const shape of ['blob','star','cloud','cat','ghost','pig']){
  const v2=['cat','ghost','pig'].includes(shape);
  const file=`lib/overlay/assets/${shape==='blob'?'blob':`companion-${shape}`}-neutral.svg`;
  let svg=fs.readFileSync(file,'utf8');
  const base=v2?'#FFF9EF':'#2FA35A';
  if(!svg.toUpperCase().includes(base)) throw new Error('base missing '+shape+' '+base);
  obj[shape]={};
  for(const p of P){
    const col=v2?p.v2:p.body;
    let s=svg.split(base).join(col);
    const b=await sharp(Buffer.from(s),{density:144}).resize(128,128).png().toBuffer();
    obj[shape][p.id]='data:image/png;base64,'+b.toString('base64');
  }
  console.log(shape,Object.keys(obj[shape]).length);
}
cl=cl.slice(0,i+marker.length)+JSON.stringify(obj)+(hadSemi?';':'')+cl.slice(j);
fs.writeFileSync('client.js',cl);
console.log('shape keys',Object.keys(obj),'palette count',P.length);
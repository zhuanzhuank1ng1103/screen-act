import fs from 'node:fs';
const c=fs.readFileSync('client.js','utf8'); const i=c.indexOf('const COMPANION_PREVIEWS = '); const j=c.indexOf('\n',i);
const obj=JSON.parse(c.slice(i+'const COMPANION_PREVIEWS = '.length,j).replace(/;\s*$/,''));
for(const [shape,pal,out] of [['lamb','original','_201_lamb_preview_original.png'],['cat','ocean','_202_cat_preview_ocean.png'],['ghost','sakura','_202_ghost_preview_sakura.png'],['blob','cloud','_203_blob_preview_cloud.png'],['star','sakura','_203_star_preview_sakura.png'],['lamb','amber','_203_lamb_preview_amber.png']]) fs.writeFileSync('bench/'+out,Buffer.from(obj[shape][pal].split(',')[1],'base64'));
console.log('saved');
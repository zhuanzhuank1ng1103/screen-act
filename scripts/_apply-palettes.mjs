import fs from 'node:fs';
let c=fs.readFileSync('client.js','utf8');
const start=c.indexOf('    const COMPANION_PALETTES = [');
if(start<0) throw new Error('palette start');
const end=c.indexOf('\n    ]', start); if(end<0) throw new Error('palette end');
const P=[
 {id:'original',name:'初代绿',desc:'最初的绿色，像刚冒出来的小芽。',body:'#2fa35a',glow:'#37ba70',v2:'#FFF9EF'},
 {id:'ocean',name:'海盐蓝',desc:'像把海面染在它身上，清清爽爽的。',body:'#2d87db',glow:'#4da6ff',v2:'#CAE6FF'},
 {id:'lavender',name:'雾紫',desc:'软乎乎的雾紫色，安静一点。',body:'#7968dc',glow:'#a590ff',v2:'#DED6FF'},
 {id:'peach',name:'蜜桃',desc:'暖一点、甜一点的颜色。',body:'#e1806c',glow:'#ff9883',v2:'#FFD8CB'},
 {id:'amber',name:'暖阳金',desc:'像一小块晒过太阳的金色。',body:'#d8a333',glow:'#f7c95e',v2:'#F7E4B3'},
 {id:'sakura',name:'樱花粉',desc:'像刚开的樱花，软软的一点粉。',body:'#F39CBA',glow:'#FFB4CA',v2:'#FFD8E3'},
 {id:'cloud',name:'云朵白',desc:'小幽灵身上的暖奶白，干净又轻。',body:'#FFF9EF',glow:'#F0E2C4',v2:'#FFF9EF'},
 {id:'mint',name:'薄荷青',desc:'凉丝丝的薄荷青，像夏天的风。',body:'#67CDB4',glow:'#8CE7CD',v2:'#CDEFE2'},
 {id:'butter',name:'奶油黄',desc:'奶油黄，像刚烤好的小饼干。',body:'#F0CF7D',glow:'#FFE49A',v2:'#F9E9BE'},
];
const text='    const COMPANION_PALETTES = [\n'+P.map(p=>'      '+JSON.stringify(p)).join(',\n')+',\n    ]';
c=c.slice(0,start)+text+c.slice(end+6);
fs.writeFileSync('client.js',c);
console.log('palettes',P.length);
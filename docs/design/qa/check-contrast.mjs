import fs from 'node:fs/promises';
const pairs = [
 ['Claro · texto/fondo','#262b3b','#fafafc'],['Claro · secundario/papel','#596176','#ffffff'],
 ['Claro · CTA morado','#ffffff','#6b3fa0'],['Claro · foco/activo','#6b3fa0','#f2eafb'],
 ['Claro · personal/lavanda','#685096','#f1edfa'],['Claro · cálido','#7c3f28','#fce8df'],
 ['Claro · confirmación','#176d63','#e7f4ef'],['Claro · texto/lavanda primaria','#262b3b','#f2eafb'],
 ['Claro · secundario/lavanda primaria','#596176','#f2eafb'],['Claro · cuerpo/papel','#262b3b','#ffffff'],
 ['Oscuro · texto/fondo','#f1f3fb','#151a29'],['Oscuro · secundario/papel','#bcc5de','#1e2639'],
 ['Oscuro · CTA morado','#2a1941','#d3b7ff'],['Oscuro · foco/activo','#d3b7ff','#3a2a52'],
 ['Oscuro · cálido','#ffceb9','#4d352f'],['Oscuro · confirmación','#a6e5d2','#25453d'],
 ['Oscuro · secundario/lavanda primaria','#bcc5de','#3a2a52'],['Oscuro · secundario/lavanda personal','#bcc5de','#332d48'],
 ['Oscuro · secundario/melocotón','#bcc5de','#4d352f'],['Oscuro · calendario seleccionado','#1e2639','#d3b7ff'],
 ['Vídeo · texto','#f2eafb','#342545'],['Vídeo oscuro · texto','#f2eafb','#0f1830'],
 ['Modal claro · texto/papel','#262b3b','#ffffff'],['Modal oscuro · texto/papel','#f1f3fb','#1e2639'],
 ['Wireframe · texto','#202020','#f1f1f1']
];
const luminance=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const results=pairs.map(([label,foreground,background])=>{const [a,b]=[luminance(foreground),luminance(background)].sort((x,y)=>x-y);const ratio=(b+.05)/(a+.05);return {label,foreground,background,ratio:Math.round(ratio*100)/100,AA:ratio>=4.5}});
await fs.writeFile(new URL('./contrast.json',import.meta.url),JSON.stringify(results,null,2));
console.log(JSON.stringify({pairs:results.length,AA:results.filter(r=>r.AA).length,minimum:Math.min(...results.map(r=>r.ratio)),failures:results.filter(r=>!r.AA)},null,2));
if(results.some(r=>!r.AA))process.exitCode=1;

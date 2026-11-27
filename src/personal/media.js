export const DEFAULT_ATTACHMENT_LIMIT=10*1024*1024;
export const ABSOLUTE_ATTACHMENT_LIMIT=50*1024*1024;
const starts=(bytes,pattern)=>pattern.every((b,i)=>bytes[i]===b);
function png(bytes){
 if(!starts(bytes,[137,80,78,71,13,10,26,10]))return false;
 let at=8,ihdr=false,idat=false;
 while(at+12<=bytes.length){const n=(bytes[at]*0x1000000+bytes[at+1]*65536+bytes[at+2]*256+bytes[at+3]);if(n>bytes.length-at-12)return false;const name=String.fromCharCode(...bytes.subarray(at+4,at+8));if(!ihdr){if(name!=='IHDR'||n!==13)return false;ihdr=true;}if(name==='IDAT'&&n>0)idat=true;at+=n+12;if(name==='IEND')return n===0&&idat&&at===bytes.length;}
 return false;
}
function jpeg(bytes){if(bytes.length<12||!starts(bytes,[255,216])||bytes.at(-2)!==255||bytes.at(-1)!==217)return false;let at=2,frame=false;while(at+3<bytes.length){if(bytes[at++]!==255)return false;while(bytes[at]===255)at++;const marker=bytes[at++];if(marker===218)return frame&&at+2<bytes.length;if(marker===217)return false;const n=bytes[at]*256+bytes[at+1];if(n<2||at+n>bytes.length)return false;if([192,193,194,195].includes(marker)&&n>=8)frame=true;at+=n;}return false;}
function pdf(bytes){if(!starts(bytes,[37,80,68,70,45])||bytes.length<20)return false;const tail=new TextDecoder('latin1').decode(bytes.subarray(Math.max(0,bytes.length-1024)));return /%%EOF\s*$/.test(tail)&&tail.includes('startxref');}
export function validateAttachment(file,limit=DEFAULT_ATTACHMENT_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1||limit>ABSOLUTE_ATTACHMENT_LIMIT)throw new TypeError('Límite no válido');
 const bytes=file?.bytes;if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>limit)throw new TypeError('Adjunto vacío o superior al límite');
 if(typeof file.name!=='string'||!file.name.trim())throw new TypeError('Nombre obligatorio');
 const valid=({'image/png':png,'image/jpeg':jpeg,'application/pdf':pdf})[file.type];
 if(!valid||!valid(bytes))throw new TypeError('Tipo o contenido de adjunto no válido');
 return bytes;
}

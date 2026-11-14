import { readdir, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
async function digest(path){
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(path))hash.update(chunk);
 return hash.digest('hex');
}

export async function scanLibrary(directory, prefix = '') {
  let files;
  try { files = await readdir(directory, {withFileTypes:true}); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const result = [];
  const stems = new Set(files.filter(file=>file.isFile()&&/\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)).map(file=>file.name.slice(0,-extname(file.name).length)));
  for (const file of files.sort((a,b) => a.name.localeCompare(b.name))) {
    const relative = prefix + file.name;
    if (file.isDirectory()) {
      result.push(...await scanLibrary(join(directory, file.name), relative + '/'));
    } else if (file.isFile() && /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      const stem = file.name.slice(0, -extname(file.name).length);
      const entry = {id:prefix + stem, filename:file.name, url:'/exercises/' + relative.split('/').map(encodeURIComponent).join('/'), metadata:null, issue:null, sourceKey:'local:/exercises/' + relative, videoId:'video:' + encodeURIComponent('local:/exercises/' + relative), contentHash:await digest(join(directory,file.name))};
      try {
        entry.metadata = JSON.parse(await readFile(join(directory, stem + '.json'), 'utf8'));
        if (!entry.metadata || typeof entry.metadata !== 'object' || Array.isArray(entry.metadata)) throw new Error('Invalid metadata');
      } catch (error) {
        entry.metadata = null;
        entry.issue = error.code === 'ENOENT' ? 'Sin ficha JSON' : 'Ficha JSON no válida';
      }
      result.push(entry);
    } else if(file.isFile()&&file.name.endsWith('.json')&&!stems.has(file.name.slice(0,-5))){
      const entry={id:relative,sourceKey:'local:/exercises/'+relative,filename:file.name,url:null,metadata:null,issue:'Sin vídeo disponible'};
      try{entry.metadata=JSON.parse(await readFile(join(directory,file.name),'utf8'));if(!entry.metadata||typeof entry.metadata!=='object'||Array.isArray(entry.metadata))throw new Error('Invalid metadata');}
      catch{entry.metadata=null;entry.issue='Ficha JSON no válida · Sin vídeo disponible';}
      result.push(entry);
    }
  }
  return result;
}

import { readdir, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

export async function scanLibrary(directory, prefix = '') {
  let files;
  try { files = await readdir(directory, {withFileTypes:true}); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const result = [];
  for (const file of files.sort((a,b) => a.name.localeCompare(b.name))) {
    const relative = prefix + file.name;
    if (file.isDirectory()) {
      result.push(...await scanLibrary(join(directory, file.name), relative + '/'));
    } else if (file.isFile() && /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      const stem = file.name.slice(0, -extname(file.name).length);
      const entry = {id:prefix + stem, filename:file.name, url:'/exercises/' + relative.split('/').map(encodeURIComponent).join('/'), metadata:null, issue:null};
      try {
        entry.metadata = JSON.parse(await readFile(join(directory, stem + '.json'), 'utf8'));
        if (!entry.metadata || typeof entry.metadata !== 'object' || Array.isArray(entry.metadata)) throw new Error('Invalid metadata');
      } catch (error) {
        entry.metadata = null;
        entry.issue = error.code === 'ENOENT' ? 'Sin ficha JSON' : 'Ficha JSON no válida';
      }
      result.push(entry);
    }
  }
  return result;
}

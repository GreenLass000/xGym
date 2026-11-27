import {mkdtemp,cp,symlink,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'xgym-worker-version-'));
try{for(const path of ['src','public','scripts','index.html','vite.config.js','package.json'])await cp(resolve(path),join(dir,path),{recursive:true});await symlink(resolve('node_modules'),join(dir,'node_modules'));
 const build=async()=>{execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build'],{cwd:dir,stdio:'ignore'});return JSON.parse(await readFile(join(dir,'dist/precache-manifest.json'),'utf8')).version;};
 const before=await build();await writeFile(join(dir,'public/sw.js'),(await readFile(join(dir,'public/sw.js'),'utf8'))+'\n// changed worker behavior\n');const after=await build();assert.notEqual(before,after,'worker source changes must change the shell cache version');console.log('Worker source changes shell cache version');
}finally{await rm(dir,{recursive:true,force:true});}

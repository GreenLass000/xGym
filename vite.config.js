import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import { defineConfig } from 'vite';
import { scanLibrary } from './scripts/library.js';
import { resolve } from 'node:path';

let libraryDirectory=resolve('public/exercises');

export default defineConfig({
  plugins: [{
    name:'xgym-video-library',
    configResolved(config) { libraryDirectory=resolve(config.publicDir,'exercises'); },
    configureServer(server) {
      server.middlewares.use('/exercise-library.json', async (req,res,next) => {
        if (req.method !== 'GET') return next();
        try {
          const entries = await scanLibrary(resolve(server.config.publicDir, 'exercises'));
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(entries));
        } catch (error) { next(error); }
      });
    },
    async generateBundle() {
      this.emitFile({type:'asset', fileName:'exercise-library.json', source:JSON.stringify(await scanLibrary(libraryDirectory))});
    },
  }, {
    name:'xgym-offline-shell',
    enforce:'post',
    async generateBundle(options,bundle) {
      const assets=Object.keys(bundle).filter(name=>name==='index.html'||name==='exercise-library.json'||/^assets\/.*\.(?:js|css|svg|png|webp)$/.test(name));
      const urls=['/',...assets.map(name=>'/'+name),'/manifest.webmanifest','/favicon.svg','/icons/icon-192.png','/icons/icon-512.png','/icons/icon-maskable-512.png'];
      const publicFiles=['manifest.webmanifest','favicon.svg','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png'];
      const hash=createHash('sha256').update(assets.map(name=>name+String(bundle[name].code??bundle[name].source)).join(''));
      for(const file of publicFiles)hash.update(await readFile(resolve('public',file)));
      const source=await readFile(resolve('public/sw.js'),'utf8');
      hash.update(source);
      const version=hash.digest('hex').slice(0,16);
      const metadata={version,urls};
      this.emitFile({type:'asset',fileName:'precache-manifest.json',source:JSON.stringify(metadata,null,2)});
      this.emitFile({type:'asset',fileName:'sw.js',source:source.replace('/* XGYM_PRECACHE */ null',JSON.stringify(metadata))});
    },
  }],
});

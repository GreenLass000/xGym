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
  }],
});
